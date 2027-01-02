import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  geoGraticule10,
  geoInterpolate,
  geoDistance,
} from 'd3-geo';
import { feature } from 'topojson-client';
import worldAtlasCountries from 'world-atlas/countries-110m.json';
import { Globe2, Building2, Map as MapIcon, X } from 'lucide-react';
import OdometerNumber from '../hud/OdometerNumber';
import { Badge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import {
  KOREA_HUB_COORDS,
  GLOBAL_REGION_NODES,
  formatCoordinates,
} from '../../data/geo/geoRegistry';
import { getCategoryLabel, getCategoryColorVar } from '../../constants/categories';
import { getCategoryIcon, shortenSourceName } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

const MAP_W = 860;
const MAP_H = 296;

const GLOBAL_NODE_BY_ID = new Map(GLOBAL_REGION_NODES.map((n) => [n.id, n]));

/**
 * 평면 세계지도에서 유럽/미국 동부 밀집 핀의 라벨 겹침을 방지하는 오프셋
 */
const FLAT_LABEL_OFFSET = {
  '해외/미국': { dx: -26, dy: 14 },
  '해외/캐나다': { dx: -12, dy: -16 },
  '국제기구/학술': { dx: 30, dy: -12 },
  '국제기구/WorldBank': { dx: 34, dy: 14 },
  '해외/영국': { dx: -28, dy: -10 },
  '국제기구/OECD': { dx: -30, dy: 14 },
  '국제기구/UNESCO': { dx: 24, dy: 18 },
  '해외/독일': { dx: 26, dy: 2 },
  '해외/에스토니아': { dx: 34, dy: -6 },
  '해외/핀란드': { dx: 4, dy: -18 },
  '해외/일본': { dx: 28, dy: 0 },
  '해외/싱가포르': { dx: -24, dy: 14 },
  '해외/호주': { dx: 0, dy: 16 },
};

function buildGeodesicLine(fromCoords, toCoords, steps = 26) {
  const interp = geoInterpolate(fromCoords, toCoords);
  const coords = [];
  for (let i = 0; i <= steps; i += 1) {
    coords.push(interp(i / steps));
  }
  return { type: 'LineString', coordinates: coords };
}

/**
 * Lens 2: 실제 세계 지도(NaturalEarth1) ↔ 3D 회전 지구본(Orthographic) 글로벌 아크 레이더
 * - world-atlas 110m 실세계 국가 경계 + 한국(KR) ↔ 해외 11개국·국제기구 대권(Great-Circle) 텔레메트리 아크
 * - 국가 핀 클릭 시 하단 해외 도시에 해당 국가/기구만 즉시 필터링
 */
export default function GlobalArcRadar({
  globalData,
  selectedDomain,
  setSelectedDomain,
  onOpenPolicyById,
  calmMode = false,
}) {
  const [projMode, setProjMode] = useState('flat'); // 'flat' | 'globe'
  const [rotation, setRotation] = useState({ lon: -95, lat: -26 });
  const [hoveredRegion, setHoveredRegion] = useState(null);
  const [pickedRegion, setPickedRegion] = useState(null);
  const dragRef = useRef({ active: false, startX: 0, startY: 0, startLon: -95, startLat: -26 });

  const overview = globalData?.domain_overview || [];
  const domSide = globalData?.domestic || { count: 0, top_keywords: [], highlights: [] };
  const globSide = globalData?.global || { count: 0, top_keywords: [], countries: [], highlights: [] };
  const shared = globalData?.shared_concepts || [];
  const activeDomain = globalData?.active_domain || selectedDomain;

  // 3D 지구본 부드러운 자동 회전 (Calm Mode & 드래그 중 자동 정지)
  useEffect(() => {
    if (projMode !== 'globe' || calmMode) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined;
    }
    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(60, now - lastTime);
      lastTime = now;
      if (!dragRef.current.active && document.visibilityState === 'visible') {
        setRotation((prev) => ({
          ...prev,
          lon: (prev.lon - dt * 0.0085 + 360) % 360 - 180,
        }));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [projMode, calmMode]);

  // 정적 세계 GeoJSON 1회 파싱 (남극 제외로 가시 면적 극대화)
  const worldGeo = useMemo(() => {
    const fc = feature(worldAtlasCountries, worldAtlasCountries.objects.countries);
    return {
      type: 'FeatureCollection',
      features: fc.features.filter((f) => String(f.id).padStart(3, '0') !== '010'),
    };
  }, []);

  const graticuleGeo = useMemo(() => geoGraticule10(), []);

  // 해외 국가별 문서 수 매핑 (ISO numeric + region node)
  const { activeNodes, isoCounts, maxCountry } = useMemo(() => {
    const rawCountries = Array.isArray(globSide.countries) ? globSide.countries : [];
    const isoMap = new Map();
    const matchedNodes = [];

    rawCountries.forEach((c) => {
      const regionId = c.region || '';
      const node =
        GLOBAL_NODE_BY_ID.get(regionId) ||
        GLOBAL_REGION_NODES.find(
          (n) =>
            !n.isHub &&
            (n.id === regionId ||
              regionId.includes(n.shortLabel) ||
              n.id.endsWith(`/${regionId.replace(/^해외\/|^국제기구\//, '')}`))
        );
      if (!node) return;
      const count = Number(c.count || 0);
      matchedNodes.push({
        ...node,
        regionKey: regionId,
        count,
        displayLabel: regionId.replace(/^해외\/|^국제기구\//, ''),
      });
      if (node.isoNumeric) {
        isoMap.set(node.isoNumeric, (isoMap.get(node.isoNumeric) || 0) + count);
      }
    });

    return {
      activeNodes: matchedNodes,
      isoCounts: isoMap,
      maxCountry: Math.max(...matchedNodes.map((n) => n.count || 1), 1),
    };
  }, [globSide.countries]);

  // 현재 투영(평면 NaturalEarth1 | 3D Orthographic 지구본) 계산
  const projection = useMemo(() => {
    if (projMode === 'globe') {
      return geoOrthographic()
        .scale(132)
        .translate([MAP_W * 0.5, MAP_H * 0.5])
        .rotate([rotation.lon, rotation.lat, 0])
        .clipAngle(90);
    }
    return geoNaturalEarth1()
      .rotate([-12, 0])
      .fitExtent(
        [
          [12, 8],
          [MAP_W - 12, MAP_H - 8],
        ],
        worldGeo
      );
  }, [projMode, rotation.lon, rotation.lat, worldGeo]);

  const pathGen = useMemo(() => geoPath(projection), [projection]);

  const isFrontVisible = (coords) => {
    if (projMode !== 'globe') return true;
    const center = [-rotation.lon, -rotation.lat];
    return geoDistance(coords, center) <= Math.PI * 0.49;
  };

  const krPoint = isFrontVisible(KOREA_HUB_COORDS) ? projection(KOREA_HUB_COORDS) : null;

  const projectedNodes = useMemo(() => {
    return activeNodes
      .map((node) => {
        const visible = isFrontVisible(node.coords);
        const pt = visible ? projection(node.coords) : null;
        const arcPath = pathGen(buildGeodesicLine(KOREA_HUB_COORDS, node.coords)) || '';
        const baseOff = FLAT_LABEL_OFFSET[node.id] || { dx: 0, dy: -14 };
        const off =
          projMode === 'flat'
            ? baseOff
            : { dx: Math.round(baseOff.dx * 0.72), dy: Math.round(baseOff.dy * 0.9) };
        return {
          ...node,
          visible: Boolean(visible && pt),
          x: pt ? pt[0] : 0,
          y: pt ? pt[1] : 0,
          lx: pt ? pt[0] + off.dx : 0,
          ly: pt ? pt[1] + off.dy : 0,
          arcPath,
        };
      })
      .filter((n) => n.visible || n.arcPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNodes, projection, pathGen, projMode, rotation.lon, rotation.lat]);

  const handleGlobePointerDown = (e) => {
    if (projMode !== 'globe') return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startLon: rotation.lon,
      startLat: rotation.lat,
    };
  };

  const handleGlobePointerMove = (e) => {
    const d = dragRef.current;
    if (!d.active || projMode !== 'globe') return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    setRotation({
      lon: d.startLon + dx * 0.42,
      lat: Math.max(-68, Math.min(68, d.startLat - dy * 0.35)),
    });
  };

  const handleGlobePointerUp = () => {
    dragRef.current.active = false;
  };

  const hoveredNode = useMemo(
    () => (hoveredRegion ? activeNodes.find((n) => n.regionKey === hoveredRegion) || null : null),
    [hoveredRegion, activeNodes]
  );

  const visibleGlobalHighlights = useMemo(() => {
    const list = globSide.highlights || [];
    if (!pickedRegion) return list;
    return list.filter((d) => d.region === pickedRegion);
  }, [globSide.highlights, pickedRegion]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5 pb-20 md:pb-4">
      {/* 1. 도메인 아이콘 도크 */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
        {overview.map((item) => {
          const Icon = getCategoryIcon(item.domain);
          const color = getCategoryColorVar(item.domain);
          const active = activeDomain === item.domain;
          return (
            <AppTooltip
              key={item.domain}
              content={`${getCategoryLabel(item.domain)} · KR ${item.domestic_count} / GLB ${item.global_count}`}
            >
              <button
                type="button"
                onClick={() => {
                  setPickedRegion(null);
                  setSelectedDomain(item.domain);
                }}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 text-[11.5px] font-medium transition-colors',
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon size={13} style={{ color: active ? 'var(--accent)' : color }} />
                <span>{getCategoryLabel(item.domain)}</span>
                <span className="font-mono text-[10px] text-[var(--text-dim)] tabular-nums">
                  {item.domestic_count}/{item.global_count}
                </span>
              </button>
            </AppTooltip>
          );
        })}
      </div>

      {/* 2. 실제 세계 지도(NaturalEarth1) ↔ 3D 지구본(Orthographic) 글로벌 아크 레이더 */}
      <div className="hud-grid-bg hud-corner-frame relative shrink-0 overflow-hidden rounded-[12px] border border-[var(--border-default)] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="hud-mono-label text-[var(--accent)]">GLOBAL GEOSPATIAL RADAR</span>
            <Badge variant="accent" size="xs">
              {getCategoryLabel(activeDomain)}
            </Badge>
            {pickedRegion && (
              <button
                type="button"
                onClick={() => setPickedRegion(null)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--signal)]/50 bg-[var(--signal-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--signal)]"
              >
                <span>{pickedRegion.replace(/^해외\/|^국제기구\//, '')}</span>
                <X size={10} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="text-[var(--accent)]">
                KR <OdometerNumber value={domSide.count} className="font-bold" />
              </span>
              <span className="text-[var(--text-dim)]">/</span>
              <span className="text-[var(--signal)]">
                GLB <OdometerNumber value={globSide.count} className="font-bold" />
              </span>
            </div>

            <div
              role="group"
              aria-label="글로벌 지도 투영 전환"
              className="inline-flex items-center gap-0.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)]/90 p-0.5"
            >
              <button
                type="button"
                onClick={() => setProjMode('flat')}
                className={cn(
                  'inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[10.5px] font-semibold transition-colors',
                  projMode === 'flat'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                <MapIcon size={11} />
                <span>세계 지도</span>
              </button>
              <button
                type="button"
                onClick={() => setProjMode('globe')}
                className={cn(
                  'inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[10.5px] font-semibold transition-colors',
                  projMode === 'globe'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                <Globe2 size={11} />
                <span>3D 지구본</span>
              </button>
            </div>
          </div>
        </div>

        <div className="relative mt-1.5">
          <svg
            viewBox={`0 0 ${MAP_W} ${MAP_H}`}
            onPointerDown={handleGlobePointerDown}
            onPointerMove={handleGlobePointerMove}
            onPointerUp={handleGlobePointerUp}
            onPointerLeave={handleGlobePointerUp}
            className={cn(
              'h-[220px] sm:h-[275px] w-full select-none',
              projMode === 'globe' && 'cursor-grab active:cursor-grabbing touch-none'
            )}
            role="img"
            aria-label="대한민국과 해외 주요국·국제기구 교육정책 지리 아크 지도"
          >
            <defs>
              <radialGradient id="globe-ocean-grad" cx="44%" cy="38%" r="58%">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" />
                <stop offset="70%" stopColor="var(--bg-surface)" stopOpacity="0.55" />
                <stop offset="100%" stopColor="var(--bg-void)" stopOpacity="0.92" />
              </radialGradient>
            </defs>

            {/* 지구본 구체 배경 또는 평면 경위도 그리드 */}
            {projMode === 'globe' && (
              <circle
                cx={MAP_W * 0.5}
                cy={MAP_H * 0.5}
                r="132"
                fill="url(#globe-ocean-grad)"
                stroke="var(--accent-border)"
                strokeWidth="1.2"
              />
            )}

            <path
              d={pathGen(graticuleGeo) || ''}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.11"
              strokeWidth="0.55"
            />

            {/* 실제 세계 국가 대륙 폴리곤 */}
            <g>
              {worldGeo.features.map((feat, idx) => {
                const iso = String(feat.id || '').padStart(3, '0');
                const isKorea = iso === '410';
                const cnt = isoCounts.get(iso) || 0;
                const intensity = cnt > 0 ? Math.max(0.28, cnt / maxCountry) : 0;
                const d = pathGen(feat);
                if (!d) return null;

                return (
                  <path
                    key={`${iso}-${idx}`}
                    d={d}
                    style={{
                      fill: isKorea
                        ? 'color-mix(in oklch, var(--accent) 72%, var(--bg-surface))'
                        : cnt > 0
                          ? `color-mix(in oklch, var(--signal) ${Math.round(intensity * 56)}%, var(--bg-surface))`
                          : 'color-mix(in oklch, var(--accent) 11%, var(--bg-elevated))',
                      stroke: isKorea
                        ? 'var(--accent)'
                        : cnt > 0
                          ? 'var(--signal)'
                          : 'var(--border-strong)',
                      strokeOpacity: isKorea || cnt > 0 ? 0.85 : 0.48,
                      strokeWidth: isKorea ? 1.25 : cnt > 0 ? 0.9 : 0.55,
                      transition: 'fill 160ms ease',
                    }}
                  />
                );
              })}
            </g>

            {/* 한국 ↔ 해외 국가·기구 실제 대권(Great-Circle) 텔레메트리 아크 */}
            <g className="pointer-events-none">
              {projectedNodes.map((node) => {
                if (!node.arcPath) return null;
                const ratio = (node.count || 1) / maxCountry;
                const isFocused = pickedRegion === node.regionKey || hoveredRegion === node.regionKey;
                return (
                  <path
                    key={`arc-${node.regionKey}`}
                    d={node.arcPath}
                    fill="none"
                    stroke={isFocused ? 'var(--accent)' : 'var(--signal)'}
                    strokeOpacity={isFocused ? 0.95 : 0.35 + ratio * 0.45}
                    strokeWidth={isFocused ? 2.1 : 1 + ratio * 1.4}
                    strokeDasharray="5 5"
                    className={!calmMode ? 'hud-dash-stream' : undefined}
                  />
                );
              })}
            </g>

            {/* 대한민국 중심 허브 핀 */}
            {krPoint && (
              <g transform={`translate(${krPoint[0]}, ${krPoint[1]})`} className="pointer-events-none">
                <circle
                  r="10"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="1.2"
                  className={!calmMode ? 'hud-radar-ring' : undefined}
                />
                <circle
                  r="4.2"
                  fill="var(--accent)"
                  stroke="var(--bg-void)"
                  strokeWidth="1.2"
                />
                <g transform="translate(0, 14)">
                  <rect
                    x="-20"
                    y="-7.5"
                    width="40"
                    height="15"
                    rx="4"
                    fill="color-mix(in oklch, var(--accent) 24%, var(--bg-void))"
                    stroke="var(--accent)"
                    strokeWidth="0.9"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="font-mono"
                    style={{ fontSize: '8.5px', fontWeight: 800, fill: 'var(--accent)' }}
                  >
                    KR {domSide.count}
                  </text>
                </g>
              </g>
            )}

            {/* 해외 국가·기구 인터랙티브 핀 & 라벨 필 */}
            {projectedNodes
              .filter((n) => n.visible)
              .map((node) => {
                const isPicked = pickedRegion === node.regionKey;
                const isHov = hoveredRegion === node.regionKey;
                const ratio = (node.count || 1) / maxCountry;
                const labelTxt = `${node.displayLabel} ${node.count}`;
                const pillW = Math.max(42, labelTxt.length * 6.2 + 12);

                return (
                  <g
                    key={`node-${node.regionKey}`}
                    onClick={() =>
                      setPickedRegion((prev) => (prev === node.regionKey ? null : node.regionKey))
                    }
                    onMouseEnter={() => setHoveredRegion(node.regionKey)}
                    onMouseLeave={() => setHoveredRegion(null)}
                    className="cursor-pointer"
                  >
                    <line
                      x1={node.x}
                      y1={node.y}
                      x2={node.lx}
                      y2={node.ly}
                      stroke={isPicked || isHov ? 'var(--accent)' : 'var(--signal)'}
                      strokeOpacity="0.55"
                      strokeWidth="0.75"
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={3.2 + ratio * 2.4}
                      fill={isPicked ? 'var(--accent)' : 'var(--signal)'}
                      fillOpacity="0.28"
                      stroke={isPicked ? 'var(--accent)' : 'var(--signal)'}
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r="2.2"
                      fill={isPicked ? 'var(--accent)' : 'var(--signal)'}
                    />
                    <g transform={`translate(${node.lx}, ${node.ly})`}>
                      <rect
                        x={-pillW * 0.5}
                        y="-7.5"
                        width={pillW}
                        height="15"
                        rx="4"
                        style={{
                          fill: isPicked
                            ? 'color-mix(in oklch, var(--accent) 26%, var(--bg-void))'
                            : 'color-mix(in oklch, var(--bg-void) 88%, transparent)',
                          stroke: isPicked
                            ? 'var(--accent)'
                            : isHov
                              ? 'var(--signal)'
                              : 'var(--border-default)',
                          strokeWidth: isPicked || isHov ? 1.1 : 0.7,
                        }}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="pointer-events-none font-sans tabular-nums"
                        style={{
                          fontSize: '8.8px',
                          fontWeight: isPicked || isHov ? 700 : 600,
                          fill: 'var(--text-primary)',
                        }}
                      >
                        {node.displayLabel}{' '}
                        <tspan
                          className="font-mono"
                          style={{
                            fill: isPicked ? 'var(--accent)' : 'var(--signal)',
                            fontWeight: 700,
                          }}
                        >
                          {node.count}
                        </tspan>
                      </text>
                    </g>
                  </g>
                );
              })}
          </svg>

          {hoveredNode && (
            <div className="pointer-events-none absolute bottom-2 right-2 z-10 rounded-[9px] border border-[var(--accent-border)] bg-[var(--bg-glass-strong)] px-2.5 py-1.5 backdrop-blur-xl shadow-[var(--shadow-md)]">
              <div className="flex items-center gap-1.5">
                <span className="hud-mono-label text-[var(--signal)]">{hoveredNode.shortLabel}</span>
                <span className="text-[11.5px] font-bold text-[var(--text-primary)]">
                  {hoveredNode.label}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                <span className="text-[var(--signal)] font-bold">{hoveredNode.count}건</span>
                <span>{formatCoordinates(hoveredNode.coords[0], hoveredNode.coords[1])}</span>
              </div>
            </div>
          )}

          {projMode === 'globe' && (
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-2 py-0.5 font-mono text-[9.5px] text-[var(--text-dim)] backdrop-blur-md">
              DRAG TO ROTATE 3D GLOBE
            </div>
          )}
        </div>

        {/* 한·영 교차 핵심 개념 브리지 */}
        {shared.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2">
            <span className="hud-mono-label text-[var(--text-dim)] mr-1">BRIDGE</span>
            {shared.slice(0, 6).map((sc) => (
              <Badge key={sc.global_term} variant="accent" size="xs" className="font-mono">
                {sc.domestic_term} ↔ {sc.global_term} ({sc.domestic_count}/{sc.global_count})
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* 3. 좌우 압축 도시에 스트림 */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 min-h-0">
        {/* 대한민국 */}
        <section className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--accent)]">
              <Building2 size={13} />
              <span>대한민국</span>
            </span>
            <div className="flex flex-wrap gap-1">
              {(domSide.top_keywords || []).slice(0, 4).map((k) => (
                <span
                  key={k.keyword}
                  className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]"
                >
                  #{k.keyword}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            {domSide.highlights.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-[var(--text-muted)]">국내 자료 없음</p>
            ) : (
              domSide.highlights.slice(0, 6).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                  className="hud-row rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-3 py-2 text-left"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="font-sans font-semibold text-[var(--accent)]">
                      {shortenSourceName(d.source_name)}
                    </span>
                    <span>{d.published_date}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {d.title}
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        {/* 해외 · 국제기구 */}
        <section className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--signal)]">
              <Globe2 size={13} />
              <span>
                {pickedRegion
                  ? `${pickedRegion.replace(/^해외\/|^국제기구\//, '')} 집중 보기`
                  : '해외 · OECD · UNESCO · arXiv'}
              </span>
            </span>
            <span className="font-mono text-[11px] font-bold text-[var(--signal)] tabular-nums">
              {visibleGlobalHighlights.length}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {visibleGlobalHighlights.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-[var(--text-muted)]">
                해당 영역 해외 자료 없음
              </p>
            ) : (
              visibleGlobalHighlights.slice(0, 6).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                  className="hud-row rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-3 py-2 text-left"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="font-sans font-semibold text-[var(--signal)]">
                      {shortenSourceName(d.source_name)} · {d.region}
                    </span>
                    <span>{d.published_date}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {d.title}
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
