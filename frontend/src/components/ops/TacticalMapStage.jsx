import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { feature } from 'topojson-client';
import {
  Map as MapIcon,
  Globe2,
  Orbit,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Sparkles,
  Radio,
  Waypoints,
  Compass,
} from 'lucide-react';
import {
  readMapTheme,
  buildProjection,
  pickMapTarget,
  renderTacticalMap,
  isCoordVisibleOnGlobe,
} from './mapRenderer';
import RadialTargetHud from './RadialTargetHud';
import TimelineScrubber from './TimelineScrubber';
import {
  KOREA_REGION_NODES,
  GLOBAL_REGION_NODES,
  isGlobalRegion,
  formatCoordinates,
} from '../../data/geo/geoRegistry';
import { DOC_TYPE_OPTIONS } from '../../constants/categories';
import { cn } from '../../lib/cn';

const MAP_MODES = [
  { id: 'korea', label: '대한민국 16시도', icon: MapIcon },
  { id: 'world', label: '글로벌 지도', icon: Globe2 },
  { id: 'globe', label: '3D 글로브', icon: Orbit },
];

/**
 * K-EPASS J.A.R.V.I.S. 중앙 전략 지도 스테이지.
 * - 기본 시점: 대한민국 16개 시도 ('korea'), 1클릭으로 글로벌 평면('world') 및 3D 회전 글로브('globe') 전환
 * - 드래그 회전/패닝, 휠 줌, flyTo 보간, 십자 조준선, 타깃 락온 래디얼 HUD, 타임라인 플레이백, 오토 패트롤 지원
 */
export default function TacticalMapStage({
  mapMode = 'korea',
  onChangeMapMode,
  theme = 'light',
  shouldAnimate = true,
  documents = [],
  trends = null,
  selectedRegion = '전체',
  onSelectRegion,
  selectedDocType = '전체',
  onSelectDocType,
  selectedImpactLevel = '전체',
  onToggleHighImpact,
  selectedDaysAgo = null,
  onSelectDaysAgo,
  highlightedRegions = null,
  externalPulses = [],
  isFullscreen = false,
  onToggleFullscreen,
  onRadialAction,
  playCue,
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);

  const [geoData, setGeoData] = useState({ korea: null, world: null });
  const [stageSize, setStageSize] = useState({ width: 820, height: 560 });
  const [showArcs, setShowArcs] = useState(true);
  const [autoPatrol, setAutoPatrol] = useState(false);
  const [hoveredTarget, setHoveredTarget] = useState(null);
  const [cursorCoords, setCursorCoords] = useState(null);

  // 타임라인 재생 상태
  const [timelineDate, setTimelineDate] = useState(null);
  const [timelinePlaying, setTimelinePlaying] = useState(false);

  // 60fps 명령형 카메라/포인터 상태
  const cameraRef = useRef({
    zoom: 1,
    panX: 0,
    panY: 0,
    worldZoom: 1,
    worldPanX: 0,
    worldPanY: 0,
    globeZoom: 1,
    rotLon: -127.5,
    rotLat: -34.0,
    targetRotLon: null,
    targetRotLat: null,
    velLon: 0,
    velLat: 0,
  });

  const dragRef = useRef({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0,
  });

  const cursorPosRef = useRef(null);
  const themeRef = useRef(readMapTheme());
  const localPulsesRef = useRef([]);

  // Lazy-load 로컬 TopoJSON 에셋 (Zero API Key, GitHub Pages 경로 완전 안전)
  useEffect(() => {
    let active = true;
    Promise.all([
      import('../../data/geo/kr-provinces-topo.json'),
      import('world-atlas/countries-110m.json'),
    ])
      .then(([krMod, worldMod]) => {
        if (!active) return;
        const krTopo = krMod.default || krMod;
        const worldTopo = worldMod.default || worldMod;
        const krObjKey = Object.keys(krTopo.objects)[0];
        const korea = feature(krTopo, krTopo.objects[krObjKey]);
        const world = feature(worldTopo, worldTopo.objects.countries);
        setGeoData({ korea, world });
      })
      .catch((err) => {
        console.error('지리 데이터 로드 실패:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // 테마 변경 시 캔버스 팔레트 재독출
  useEffect(() => {
    const t = setTimeout(() => {
      themeRef.current = readMapTheme();
    }, 20);
    return () => clearTimeout(t);
  }, [theme]);

  // 컨테이너 리사이즈 감지
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 60 && rect.height > 60) {
        setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 타임라인 기준 시계열 계산
  const effectiveTimeline = useMemo(() => {
    if (Array.isArray(trends?.timeline) && trends.timeline.length > 0) {
      return trends.timeline;
    }
    const counts = new Map();
    documents.forEach((d) => {
      const day = d.published_at ? String(d.published_at).slice(0, 10) : '';
      if (day) counts.set(day, (counts.get(day) || 0) + 1);
    });
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, count]) => ({ date, count }));
  }, [trends?.timeline, documents]);

  // 타임라인 플레이백 타이머
  useEffect(() => {
    if (!timelinePlaying || effectiveTimeline.length < 2) return undefined;
    const dates = effectiveTimeline.slice(-28).map((pt) => pt.date);
    const timer = setInterval(() => {
      setTimelineDate((prev) => {
        const idx = prev ? dates.indexOf(prev) : -1;
        const nextIdx = idx + 1;
        if (nextIdx >= dates.length) {
          setTimelinePlaying(false);
          return null;
        }
        return dates[nextIdx];
      });
    }, 680);
    return () => clearInterval(timer);
  }, [timelinePlaying, effectiveTimeline]);

  // 타임라인 날짜 변경 시 해당 날짜 문서 좌표에 소나 펄스 발사
  useEffect(() => {
    if (!timelineDate) return;
    const matching = documents.filter(
      (d) => d.published_at && String(d.published_at).slice(0, 10) === timelineDate
    );
    const now = performance.now();
    matching.slice(0, 12).forEach((d, idx) => {
      const node =
        KOREA_REGION_NODES.find((n) => n.id === d.region) ||
        GLOBAL_REGION_NODES.find((n) => n.id === d.region);
      if (node) {
        localPulsesRef.current.push({
          coords: node.coords,
          tone: d.impact_level === 'HIGH' ? 'alert' : isGlobalRegion(d.region) ? 'signal' : 'accent',
          bornAt: now + idx * 45,
          duration: 1.5,
          kind: 'timeline',
        });
      }
    });
  }, [timelineDate, documents]);

  // 지역별 문서 집계 (타임라인 필터 반영)
  const { regionCounts, regionHighCounts } = useMemo(() => {
    const counts = new Map();
    const highs = new Map();
    let koreaTotal = 0;
    let koreaHigh = 0;

    for (let i = 0; i < documents.length; i += 1) {
      const d = documents[i];
      if (timelineDate && d.published_at && String(d.published_at).slice(0, 10) > timelineDate) {
        continue;
      }
      const reg = d.region || '전국/중앙';
      counts.set(reg, (counts.get(reg) || 0) + 1);
      if (d.impact_level === 'HIGH') {
        highs.set(reg, (highs.get(reg) || 0) + 1);
      }
      if (!isGlobalRegion(reg)) {
        koreaTotal += 1;
        if (d.impact_level === 'HIGH') koreaHigh += 1;
      }
    }

    counts.set('대한민국', koreaTotal);
    highs.set('대한민국', koreaHigh);

    return { regionCounts: counts, regionHighCounts: highs };
  }, [documents, timelineDate]);

  // 현재 잠긴(선택된) 타깃 해석
  const lockedId = useMemo(() => {
    if (!selectedRegion || selectedRegion === '전체') return null;
    if (selectedRegion === '해외') return null;
    return selectedRegion;
  }, [selectedRegion]);

  // 타깃 잠금 시 3D 글로브 flyTo 회전 목표 설정
  useEffect(() => {
    if (!lockedId) return;
    const node =
      GLOBAL_REGION_NODES.find((n) => n.id === lockedId) ||
      KOREA_REGION_NODES.find((n) => n.id === lockedId);
    if (node && mapMode === 'globe') {
      cameraRef.current.targetRotLon = -node.coords[0];
      cameraRef.current.targetRotLat = -Math.max(-55, Math.min(55, node.coords[1]));
    }
    if (node) {
      localPulsesRef.current.push({
        coords: node.coords,
        tone: 'accent',
        bornAt: performance.now(),
        duration: 1.6,
        kind: 'laser',
      });
    }
  }, [lockedId, mapMode]);

  // 자동 순회(Auto-Patrol) 모드 — 주요 활동 지역 순차 브리핑
  useEffect(() => {
    if (!autoPatrol || !shouldAnimate) return undefined;
    const pool = (mapMode === 'korea' ? KOREA_REGION_NODES : GLOBAL_REGION_NODES).filter(
      (n) => !n.isHub && (regionCounts.get(n.id) || 0) > 0
    );
    if (pool.length === 0) return undefined;
    let idx = Math.max(
      0,
      pool.findIndex((n) => n.id === lockedId)
    );
    const timer = setInterval(() => {
      idx = (idx + 1) % pool.length;
      const next = pool[idx];
      if (onSelectRegion) onSelectRegion(next.filterValue || next.id);
    }, 5500);
    return () => clearInterval(timer);
  }, [autoPatrol, shouldAnimate, mapMode, regionCounts, lockedId, onSelectRegion]);

  // 최신 렌더링 props Ref
  const renderStateRef = useRef({});
  useEffect(() => {
    renderStateRef.current = {
      mapMode,
      geoData,
      stageSize,
      regionCounts,
      regionHighCounts,
      hoveredId: hoveredTarget?.id || null,
      lockedId,
      highlightedRegions,
      showArcs,
      externalPulses,
      shouldAnimate,
    };
  }, [
    mapMode,
    geoData,
    stageSize,
    regionCounts,
    regionHighCounts,
    hoveredTarget?.id,
    lockedId,
    highlightedRegions,
    showArcs,
    externalPulses,
    shouldAnimate,
  ]);

  // 현재 잠긴 타깃의 화면 투영 좌표 (RadialTargetHud 배치용)
  const [lockedScreenTarget, setLockedScreenTarget] = useState(null);

  const computeLockedProjection = useCallback(() => {
    if (!lockedId) {
      setLockedScreenTarget(null);
      return;
    }
    const nodes = mapMode === 'korea' ? KOREA_REGION_NODES : GLOBAL_REGION_NODES;
    const node = nodes.find((n) => n.id === lockedId);
    if (!node) {
      setLockedScreenTarget(null);
      return;
    }
    const proj = buildProjection({
      mapMode,
      width: stageSize.width,
      height: stageSize.height,
      koreaGeo: geoData.korea,
      worldGeo: geoData.world,
      camera: cameraRef.current,
    });
    if (
      mapMode === 'globe' &&
      !isCoordVisibleOnGlobe(node.coords, cameraRef.current.rotLon, cameraRef.current.rotLat)
    ) {
      setLockedScreenTarget(null);
      return;
    }
    const pt = proj(node.coords);
    if (!pt) {
      setLockedScreenTarget(null);
      return;
    }
    setLockedScreenTarget({
      ...node,
      screenX: pt[0],
      screenY: pt[1],
    });
  }, [lockedId, mapMode, stageSize, geoData]);

  // 60fps 메인 렌더링 루프
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let lastTs = performance.now();

    const drawFrame = (nowMs) => {
      const dt = Math.min(0.05, Math.max(0.004, (nowMs - lastTs) / 1000));
      lastTs = nowMs;

      const s = renderStateRef.current;
      const w = s.stageSize?.width || 820;
      const h = s.stageSize?.height || 560;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const cam = cameraRef.current;

      // 3D 글로브 flyTo 및 부드러운 자전 물리
      if (s.mapMode === 'globe') {
        if (cam.targetRotLon !== null && cam.targetRotLat !== null) {
          const dLon = ((cam.targetRotLon - cam.rotLon + 540) % 360) - 180;
          const dLat = cam.targetRotLat - cam.rotLat;
          const k = 1 - Math.exp(-dt * 6.5);
          cam.rotLon += dLon * k;
          cam.rotLat += dLat * k;
          if (Math.abs(dLon) < 0.25 && Math.abs(dLat) < 0.25) {
            cam.rotLon = cam.targetRotLon;
            cam.rotLat = cam.targetRotLat;
            cam.targetRotLon = null;
            cam.targetRotLat = null;
          }
        } else if (!dragRef.current.active) {
          // 드래그 관성 감쇠 + 은은한 자전
          cam.rotLon += cam.velLon * dt * 60;
          cam.rotLat = Math.max(-68, Math.min(68, cam.rotLat + cam.velLat * dt * 60));
          cam.velLon *= Math.pow(0.92, dt * 60);
          cam.velLat *= Math.pow(0.92, dt * 60);
          if (s.shouldAnimate && !s.lockedId && Math.abs(cam.velLon) < 0.02) {
            cam.rotLon += dt * 4.5;
          }
        }
      }

      // 만료 펄스 정리
      localPulsesRef.current = localPulsesRef.current.filter(
        (p) => nowMs - p.bornAt < (p.duration || 2.2) * 1000
      );
      const mergedPulses = [...localPulsesRef.current, ...(s.externalPulses || [])];

      const projection = buildProjection({
        mapMode: s.mapMode,
        width: w,
        height: h,
        koreaGeo: s.geoData?.korea,
        worldGeo: s.geoData?.world,
        camera: cam,
      });

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTacticalMap(ctx, w, h, {
        mapMode: s.mapMode,
        theme: themeRef.current,
        projection,
        camera: cam,
        koreaGeo: s.geoData?.korea,
        worldGeo: s.geoData?.world,
        regionCounts: s.regionCounts || new Map(),
        regionHighCounts: s.regionHighCounts || new Map(),
        hoveredId: s.hoveredId,
        lockedId: s.lockedId,
        highlightedRegions: s.highlightedRegions,
        cursorPos: cursorPosRef.current,
        showArcs: s.showArcs,
        showSweep: true,
        pulses: mergedPulses,
        nowMs,
        shouldAnimate: s.shouldAnimate,
      });
      ctx.restore();

      if (s.shouldAnimate || cam.targetRotLon !== null || Math.abs(cam.velLon) > 0.02) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    mapMode,
    theme,
    geoData,
    stageSize,
    regionCounts,
    regionHighCounts,
    hoveredTarget?.id,
    lockedId,
    highlightedRegions,
    showArcs,
    externalPulses,
    shouldAnimate,
  ]);

  // 잠긴 타깃 래디얼 위치 동기화
  useEffect(() => {
    const t = setTimeout(() => {
      computeLockedProjection();
    }, 0);
    if (mapMode !== 'globe' || !lockedId) return () => clearTimeout(t);
    const interval = setInterval(computeLockedProjection, 80);
    return () => {
      clearTimeout(t);
      clearInterval(interval);
    };
  }, [computeLockedProjection, mapMode, lockedId]);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    dragRef.current = { active: true, moved: false, lastX: x, lastY: y, downX: x, downY: y };
    cameraRef.current.targetRotLon = null;
    cameraRef.current.targetRotLat = null;
    setAutoPatrol(false);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    cursorPosRef.current = { x, y };

    const cam = cameraRef.current;
    if (dragRef.current.active) {
      const dx = x - dragRef.current.lastX;
      const dy = y - dragRef.current.lastY;
      dragRef.current.lastX = x;
      dragRef.current.lastY = y;
      if (Math.hypot(x - dragRef.current.downX, y - dragRef.current.downY) > 4) {
        dragRef.current.moved = true;
      }

      if (mapMode === 'globe') {
        const sens = 0.35 / Math.max(0.6, cam.globeZoom);
        cam.rotLon += dx * sens;
        cam.rotLat = Math.max(-68, Math.min(68, cam.rotLat - dy * sens));
        cam.velLon = dx * sens * 0.45;
        cam.velLat = -dy * sens * 0.45;
      } else if (mapMode === 'korea') {
        cam.panX += dx;
        cam.panY += dy;
      } else {
        cam.worldPanX += dx;
        cam.worldPanY += dy;
      }
      computeLockedProjection();
      return;
    }

    const proj = buildProjection({
      mapMode,
      width: stageSize.width,
      height: stageSize.height,
      koreaGeo: geoData.korea,
      worldGeo: geoData.world,
      camera: cam,
    });

    if (proj.invert) {
      const ll = proj.invert([x, y]);
      if (ll && Number.isFinite(ll[0]) && Number.isFinite(ll[1])) {
        setCursorCoords({ lon: ll[0], lat: ll[1] });
      }
    }

    const hit = pickMapTarget({
      mx: x,
      my: y,
      mapMode,
      projection: proj,
      camera: cam,
      koreaGeo: geoData.korea,
      worldGeo: geoData.world,
    });
    setHoveredTarget((prev) => (prev?.id === hit?.id ? prev : hit));
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (wasMoved) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const proj = buildProjection({
      mapMode,
      width: stageSize.width,
      height: stageSize.height,
      koreaGeo: geoData.korea,
      worldGeo: geoData.world,
      camera: cameraRef.current,
    });
    const hit = pickMapTarget({
      mx: x,
      my: y,
      mapMode,
      projection: proj,
      camera: cameraRef.current,
      koreaGeo: geoData.korea,
      worldGeo: geoData.world,
    });

    if (hit) {
      if (playCue) playCue('lock');
      const nextVal = lockedId === hit.id ? '전체' : hit.filterValue || hit.id;
      if (onSelectRegion) onSelectRegion(nextVal);
    } else if (lockedId) {
      if (playCue) playCue('tick');
      if (onSelectRegion) onSelectRegion('전체');
    }
  };

  const handlePointerLeave = () => {
    cursorPosRef.current = null;
    setHoveredTarget(null);
    setCursorCoords(null);
  };

  const handleZoom = useCallback(
    (factor) => {
      const cam = cameraRef.current;
      if (mapMode === 'korea') {
        cam.zoom = Math.max(0.75, Math.min(3.5, cam.zoom * factor));
      } else if (mapMode === 'globe') {
        cam.globeZoom = Math.max(0.7, Math.min(2.6, cam.globeZoom * factor));
      } else {
        cam.worldZoom = Math.max(0.85, Math.min(3.2, cam.worldZoom * factor));
      }
      computeLockedProjection();
      if (playCue) playCue('tick');
    },
    [mapMode, computeLockedProjection, playCue]
  );

  const handleResetView = useCallback(() => {
    cameraRef.current = {
      zoom: 1,
      panX: 0,
      panY: 0,
      worldZoom: 1,
      worldPanX: 0,
      worldPanY: 0,
      globeZoom: 1,
      rotLon: -127.5,
      rotLat: -34.0,
      targetRotLon: null,
      targetRotLat: null,
      velLon: 0,
      velLat: 0,
    };
    setTimelineDate(null);
    setTimelinePlaying(false);
    computeLockedProjection();
    if (playCue) playCue('switch');
  }, [computeLockedProjection, playCue]);

  const handleWheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    handleZoom(factor);
  };

  return (
    <section
      ref={stageRef}
      aria-label="실시간 교육정책 전략 지도"
      className={cn(
        'hud-panel hud-corners relative flex flex-col overflow-hidden rounded-[14px]',
        isFullscreen ? 'h-[calc(100dvh-var(--header-height)-var(--ticker-height)-12px)]' : 'min-h-[460px] xl:h-full'
      )}
    >
      {/* 60fps 메인 인터랙티브 지리 캔버스 */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
        onDoubleClick={handleResetView}
        className={cn(
          'block h-full w-full touch-none select-none',
          hoveredTarget ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        )}
      />

      {/* 상단 좌측: 지도 시점 전환 (대한민국 16시도 기본 ↔ 세계 ↔ 3D 글로브) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div
            role="tablist"
            aria-label="지도 투영 모드"
            className="hud-panel inline-flex items-center gap-0.5 rounded-[10px] p-0.5"
          >
            {MAP_MODES.map((m) => {
              const Icon = m.icon;
              const active = mapMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (playCue) playCue('switch');
                    onChangeMapMode(m.id);
                  }}
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-semibold transition-all whitespace-nowrap',
                    active
                      ? 'bg-[var(--accent)] text-[var(--text-inverse)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Icon size={12.5} />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* 5대 데이터군 레이어 필터 칩 */}
          <div className="hud-panel hidden sm:inline-flex items-center gap-0.5 rounded-[10px] p-0.5">
            {DOC_TYPE_OPTIONS.map((dt) => {
              const active = selectedDocType === dt.value;
              return (
                <button
                  key={dt.value}
                  type="button"
                  onClick={() => {
                    if (playCue) playCue('tick');
                    onSelectDocType(dt.value);
                  }}
                  className={cn(
                    'h-7 rounded-[7px] px-2 text-[11px] font-medium transition-colors whitespace-nowrap',
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold border border-[var(--accent-border)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {dt.value === '전체' ? '전체군' : dt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 상단 우측: 전술 오버레이 토글 & 카메라 컨트롤 */}
        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (playCue) playCue('tick');
              onToggleHighImpact();
            }}
            className={cn(
              'hud-panel inline-flex h-7.5 items-center gap-1 rounded-[8px] px-2 text-[11px] font-semibold transition-colors',
              selectedImpactLevel === 'HIGH'
                ? 'border-[var(--status-alert)] bg-[var(--status-alert-soft)] text-[var(--status-alert)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Sparkles size={11.5} />
            <span className="hidden md:inline">HIGH</span>
          </button>

          <button
            type="button"
            onClick={() => setShowArcs((v) => !v)}
            title="시그널 아크 표시 전환"
            className={cn(
              'hud-panel inline-flex h-7.5 items-center gap-1 rounded-[8px] px-2 text-[11px] font-semibold transition-colors',
              showArcs
                ? 'border-[var(--accent-border)] text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            )}
          >
            <Waypoints size={12} />
            <span className="hidden lg:inline">아크</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (playCue) playCue('switch');
              setAutoPatrol((v) => !v);
            }}
            title="주요 권역 자동 순회 브리핑"
            className={cn(
              'hud-panel inline-flex h-7.5 items-center gap-1 rounded-[8px] px-2 text-[11px] font-semibold transition-colors',
              autoPatrol
                ? 'border-[var(--signal)] bg-[var(--signal-soft)] text-[var(--signal)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Radio size={11.5} />
            <span className="hidden lg:inline">순회</span>
          </button>

          <div className="hud-panel inline-flex items-center rounded-[8px] p-0.5">
            <button
              type="button"
              onClick={() => handleZoom(1.22)}
              aria-label="지도 확대"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ZoomIn size={13} />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.82)}
              aria-label="지도 축소"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ZoomOut size={13} />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              aria-label="시점 초기화"
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw size={12.5} />
            </button>
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? '전체화면 해제' : '지도 홀로그램 전체화면'}
                className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
              >
                {isFullscreen ? <Minimize2 size={12.5} /> : <Maximize2 size={12.5} />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 호버 즉석 홀로그램 콜아웃 카드 */}
      {hoveredTarget && hoveredTarget.id !== lockedId && (
        <div
          style={{
            left: Math.max(12, Math.min(stageSize.width - 210, hoveredTarget.screenX + 18)),
            top: Math.max(54, Math.min(stageSize.height - 150, hoveredTarget.screenY - 26)),
          }}
          className="hud-panel pointer-events-none absolute z-20 w-[194px] rounded-[10px] px-3 py-2 shadow-[var(--shadow-md)]"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="hud-eyebrow text-[var(--accent)]">TARGET SCAN</span>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {hoveredTarget.scope === 'global' ? 'GLOBAL' : 'KOREA'}
            </span>
          </div>
          <div className="mt-0.5 text-[12.5px] font-bold text-[var(--text-primary)] truncate">
            {hoveredTarget.label}
          </div>
          <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span className="text-[var(--text-secondary)]">
              문서 <strong className="text-[var(--accent)]">{regionCounts.get(hoveredTarget.id) || 0}</strong>건
            </span>
            {(regionHighCounts.get(hoveredTarget.id) || 0) > 0 && (
              <span className="text-[var(--status-alert)] font-bold">
                HIGH {regionHighCounts.get(hoveredTarget.id)}
              </span>
            )}
          </div>
          <div className="mt-1 text-[10px] text-[var(--text-muted)]">클릭하여 타깃 락온 · 퀵 메뉴</div>
        </div>
      )}

      {/* 타깃 락온 J.A.R.V.I.S. 래디얼 퀵 액션 링 */}
      {lockedScreenTarget && (
        <RadialTargetHud
          target={lockedScreenTarget}
          containerWidth={stageSize.width}
          containerHeight={stageSize.height}
          count={regionCounts.get(lockedScreenTarget.id) || 0}
          highCount={regionHighCounts.get(lockedScreenTarget.id) || 0}
          onAction={onRadialAction}
          onRelease={() => onSelectRegion && onSelectRegion('전체')}
        />
      )}

      {/* 하단 좌표 텔레메트리 + 타임라인 플레이백 스크러버 */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--bg-hud)]/85 px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] tabular-nums backdrop-blur-md border border-[var(--border-subtle)]">
            <Compass size={10.5} className="text-[var(--accent)]" />
            <span>
              {cursorCoords
                ? formatCoordinates(cursorCoords.lon, cursorCoords.lat)
                : mapMode === 'korea'
                  ? '36.48°N · 127.29°E [KR-THEATER]'
                  : 'GLOBAL EDUCATION TELEMETRY'}
            </span>
          </span>
          <span className="hidden sm:inline-flex items-center gap-2 rounded-[6px] bg-[var(--bg-hud)]/85 px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)] backdrop-blur-md border border-[var(--border-subtle)]">
            <span>드래그: {mapMode === 'globe' ? '지구본 회전' : '이동'}</span>
            <span>·</span>
            <span>휠: 줌</span>
            <span>·</span>
            <span>M: 시점 전환</span>
          </span>
        </div>

        <TimelineScrubber
          timeline={effectiveTimeline}
          selectedDaysAgo={selectedDaysAgo}
          onSelectDaysAgo={onSelectDaysAgo}
          activeDate={timelineDate}
          onSelectDate={setTimelineDate}
          isPlaying={timelinePlaying}
          onTogglePlay={() => {
            if (!timelinePlaying && !timelineDate && effectiveTimeline.length > 0) {
              setTimelineDate(effectiveTimeline.slice(-28)[0].date);
            }
            setTimelinePlaying((v) => !v);
          }}
        />
      </div>
    </section>
  );
}
