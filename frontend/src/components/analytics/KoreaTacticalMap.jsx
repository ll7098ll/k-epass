import React, { useMemo, useState, useRef, useCallback } from 'react';
import { geoMercator, geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import { ZoomIn, ZoomOut, Crosshair } from 'lucide-react';
import krProvincesTopo from '../../data/geo/kr-provinces-topo.json';
import {
  KOREA_REGION_NODES,
  KOREA_HUB_COORDS,
  formatCoordinates,
} from '../../data/geo/geoRegistry';
import { Button } from '../ui/Button';
import { AppTooltip } from '../ui/Tooltip';
import { cn } from '../../lib/cn';

const VIEW_W = 560;
const VIEW_H = 580;

/**
 * 수도권·충청·부울경 밀집 광역시의 라벨 겹침을 방지하는 정밀 오프셋 (px, 기본 줌 기준)
 * leader: true 인 경우 실제 시청/교육청 좌표 핀에서 라벨 필까지 1px 전술 지시선 연결
 */
const LABEL_LAYOUT = {
  인천: { dx: -52, dy: -2, leader: true },
  서울: { dx: -10, dy: -28, leader: true },
  경기: { dx: 24, dy: 12, leader: true },
  강원: { dx: 4, dy: -4, leader: false },
  충남: { dx: -32, dy: 10, leader: true },
  세종: { dx: -2, dy: -20, leader: true },
  대전: { dx: 12, dy: 18, leader: true },
  충북: { dx: 18, dy: -8, leader: false },
  전북: { dx: -6, dy: 4, leader: false },
  '광주·전남': { dx: 0, dy: 10, leader: false },
  경북: { dx: 6, dy: -2, leader: false },
  대구: { dx: -8, dy: -4, leader: false },
  경남: { dx: -14, dy: 6, leader: false },
  울산: { dx: 44, dy: -8, leader: true },
  부산: { dx: 42, dy: 14, leader: true },
  제주: { dx: 0, dy: 24, leader: false },
};

const NODE_META_MAP = new Map(KOREA_REGION_NODES.map((n) => [n.id, n]));

const MOE_BEACON = {
  id: '전국/중앙',
  label: '중앙 · 교육부',
  shortLabel: 'MOE',
  code: 'KR-MOE',
  coords: KOREA_HUB_COORDS,
  x: 462,
  y: 92,
};

/**
 * 실제 통계청(KOSTAT) 16개 시도 행정경계 TopoJSON + d3-geo Mercator 투영 전술 지도
 * - 대구 군위군 통합 · 광주·전남 통합교육청 · 제주 · 울릉도/독도 · 서남해 도서 실경계 반영
 * - 휠 줌 / 드래그 팬 / 화면 맞춤 컨트롤 + 겹침 없는 광역시 지시선 라벨
 * - 교육부(세종) ↔ 활성 시도 데이터 빔 & 핫스팟 레이더 핑
 */
export default function KoreaTacticalMap({
  regionCounts = {},
  highCounts = {},
  selectedRegions = [],
  activeRegion = null,
  onSelectRegion,
  calmMode = false,
  controlsClassName = 'top-3 right-3',
  className,
}) {
  const [hoveredId, setHoveredId] = useState(null);
  const [transform, setTransform] = useState({ k: 1, x: 0, y: 0 });
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const svgRef = useRef(null);

  // 정적 TopoJSON → GeoJSON 1회 투영 계산
  const geoModel = useMemo(() => {
    const obj = krProvincesTopo.objects.kr_kepass_16_regions;
    const fc = feature(krProvincesTopo, obj);
    const projection = geoMercator().fitExtent(
      [
        [44, 34],
        [VIEW_W - 44, VIEW_H - 36],
      ],
      fc
    );
    const pathGen = geoPath(projection);

    const regions = fc.features.map((feat) => {
      const id = feat.properties?.id || feat.properties?.name || '';
      const meta = NODE_META_MAP.get(id);
      const pin = meta ? projection(meta.coords) : pathGen.centroid(feat);
      const layout = LABEL_LAYOUT[id] || { dx: 0, dy: 0, leader: false };
      return {
        id,
        name: feat.properties?.name || id,
        shortLabel: meta?.shortLabel || id,
        label: meta?.label || feat.properties?.name || id,
        code: meta?.code || `KR-${feat.properties?.code || ''}`,
        coords: meta?.coords || [127.5, 36.2],
        d: pathGen(feat) || '',
        px: pin[0],
        py: pin[1],
        lx: pin[0] + layout.dx,
        ly: pin[1] + layout.dy,
        leader: layout.leader,
      };
    });

    // 외곽 해안선 & 내부 시도 경계선 분리 렌더링 (선명도 극대화)
    const outerMesh = pathGen(mesh(krProvincesTopo, obj, (a, b) => a === b)) || '';
    const innerMesh = pathGen(mesh(krProvincesTopo, obj, (a, b) => a !== b)) || '';

    // 경위도 전술 그리드 라인 (34°N, 36°N, 38°N / 126°E, 128°E, 130°E)
    const latLines = [34, 36, 38].map((lat) => {
      const p1 = projection([124.2, lat]);
      const p2 = projection([132.2, lat]);
      return { lat, y: p1[1], x1: p1[0], x2: p2[0] };
    });
    const lonLines = [126, 128, 130].map((lon) => {
      const p1 = projection([lon, 39.2]);
      const p2 = projection([lon, 32.6]);
      return { lon, x: p1[0], y1: p1[1], y2: p2[1] };
    });

    const sejongHub = projection(KOREA_HUB_COORDS);
    return {
      regions,
      outerMesh,
      innerMesh,
      latLines,
      lonLines,
      hubX: sejongHub[0],
      hubY: sejongHub[1],
    };
  }, []);

  const enriched = useMemo(() => {
    const list = geoModel.regions.map((r) => {
      const count = Number(regionCounts[r.id] || 0);
      const high = Number(highCounts[r.id] || 0);
      return { ...r, count, high };
    });
    const maxCount = Math.max(...list.map((c) => c.count), 1);
    const ranked = [...list].sort((a, b) => b.count - a.count);
    const hotspotIds = new Set(ranked.slice(0, 3).filter((x) => x.count > 0).map((x) => x.id));
    return {
      regions: list.map((c) => ({
        ...c,
        intensity: c.count > 0 ? Math.max(0.18, c.count / maxCount) : 0,
        isHotspot: hotspotIds.has(c.id),
      })),
      centralCount: Number(regionCounts['전국/중앙'] || 0),
      centralHigh: Number(highCounts['전국/중앙'] || 0),
    };
  }, [geoModel, regionCounts, highCounts]);

  const isSelected = useCallback(
    (id) => activeRegion === id || (Array.isArray(selectedRegions) && selectedRegions.includes(id)),
    [activeRegion, selectedRegions]
  );

  const activeHoverObj = useMemo(() => {
    if (!hoveredId) return null;
    if (hoveredId === '전국/중앙') {
      return {
        ...MOE_BEACON,
        count: enriched.centralCount,
        high: enriched.centralHigh,
      };
    }
    return enriched.regions.find((r) => r.id === hoveredId) || null;
  }, [hoveredId, enriched]);

  // 줌 & 팬 핸들러
  const applyZoom = useCallback((factor) => {
    setTransform((prev) => {
      const nextK = Math.max(1, Math.min(3.2, Number((prev.k * factor).toFixed(3))));
      if (nextK === 1) return { k: 1, x: 0, y: 0 };
      const ratio = nextK / prev.k;
      const cx = VIEW_W * 0.5;
      const cy = VIEW_H * 0.5;
      return {
        k: nextK,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }, []);

  const handleResetView = useCallback(() => {
    setTransform({ k: 1, x: 0, y: 0 });
  }, []);

  const handleWheel = useCallback(
    (e) => {
      e.preventDefault();
      applyZoom(e.deltaY < 0 ? 1.18 : 1 / 1.18);
    },
    [applyZoom]
  );

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: transform.x,
      origY: transform.y,
    };
  };

  const handlePointerMove = (e) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 4) d.moved = true;
    if (!d.moved) return;
    const rect = svgRef.current?.getBoundingClientRect();
    const scaleX = rect && rect.width > 0 ? VIEW_W / rect.width : 1;
    const scaleY = rect && rect.height > 0 ? VIEW_H / rect.height : 1;
    setTransform((prev) => ({
      ...prev,
      x: Math.max(-VIEW_W * 0.85, Math.min(VIEW_W * 0.85, d.origX + dx * scaleX)),
      y: Math.max(-VIEW_H * 0.85, Math.min(VIEW_H * 0.85, d.origY + dy * scaleY)),
    }));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleRegionClick = (id) => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    if (onSelectRegion) onSelectRegion(id);
  };

  // 활성/선택/핫스팟 시도로 뻗어 나가는 교육부 데이터 빔
  const beamTargets = useMemo(() => {
    const picked = enriched.regions.filter((r) => isSelected(r.id));
    if (picked.length > 0) return picked.slice(0, 4);
    return enriched.regions.filter((r) => r.isHotspot).slice(0, 3);
  }, [enriched.regions, isSelected]);

  const invScale = 1 / Math.sqrt(transform.k);

  return (
    <div
      className={cn(
        'hud-grid-bg relative flex h-full w-full items-center justify-center overflow-hidden select-none',
        className
      )}
    >
      {/* 우상단 미니 줌 컨트롤 */}
      <div
        className={cn(
          'absolute z-20 inline-flex items-center gap-0.5 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] p-0.5 backdrop-blur-xl shadow-[var(--shadow-sm)]',
          controlsClassName
        )}
      >
        <AppTooltip content="지도 확대">
          <Button
            variant="ghost"
            size="iconXs"
            onClick={() => applyZoom(1.32)}
            aria-label="지도 확대"
          >
            <ZoomIn size={13} />
          </Button>
        </AppTooltip>
        <AppTooltip content="지도 축소">
          <Button
            variant="ghost"
            size="iconXs"
            onClick={() => applyZoom(1 / 1.32)}
            disabled={transform.k <= 1.01}
            aria-label="지도 축소"
          >
            <ZoomOut size={13} />
          </Button>
        </AppTooltip>
        <AppTooltip content="한반도 전체 맞춤">
          <Button
            variant="ghost"
            size="iconXs"
            onClick={handleResetView}
            aria-label="한반도 전체 맞춤"
          >
            <Crosshair size={13} />
          </Button>
        </AppTooltip>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={cn(
          'h-full w-full max-h-[760px] max-w-[660px] touch-none',
          transform.k > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        )}
        role="img"
        aria-label="대한민국 16개 시도교육청 실제 행정경계 교육정책 전술 지도"
      >
        <defs>
          <radialGradient id="kr-tactical-aura" cx="46%" cy="50%" r="54%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" />
            <stop offset="70%" stopColor="var(--accent)" stopOpacity="0.03" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
          <filter id="kr-coast-glow" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.k})`}>
          {/* 1. 배경 전술 방사 글로우 & 경위도 그리드 */}
          <circle cx={VIEW_W * 0.45} cy={VIEW_H * 0.5} r="250" fill="url(#kr-tactical-aura)" />
          <g stroke="var(--border-strong)" strokeOpacity="0.22" fill="none" strokeDasharray="3 6">
            {geoModel.latLines.map((l) => (
              <g key={`lat-${l.lat}`}>
                <line x1={12} y1={l.y} x2={VIEW_W - 12} y2={l.y} strokeWidth={0.6 * invScale} />
                <text
                  x={16}
                  y={l.y - 4}
                  className="font-mono"
                  style={{
                    fontSize: `${8.5 * invScale}px`,
                    fill: 'var(--text-dim)',
                    stroke: 'none',
                  }}
                >
                  {l.lat}°N
                </text>
              </g>
            ))}
            {geoModel.lonLines.map((l) => (
              <g key={`lon-${l.lon}`}>
                <line x1={l.x} y1={14} x2={l.x} y2={VIEW_H - 14} strokeWidth={0.6 * invScale} />
                <text
                  x={l.x + 4}
                  y={VIEW_H - 16}
                  className="font-mono"
                  style={{
                    fontSize: `${8.5 * invScale}px`,
                    fill: 'var(--text-dim)',
                    stroke: 'none',
                  }}
                >
                  {l.lon}°E
                </text>
              </g>
            ))}
          </g>

          {/* 2. 실제 16개 시도 행정경계 폴리곤 (Choropleth 밀도 채우기) */}
          <g>
            {enriched.regions.map((reg) => {
              const picked = isSelected(reg.id);
              const isHov = hoveredId === reg.id;
              const fillPct = picked
                ? 54
                : isHov
                  ? Math.round(Math.min(62, reg.intensity * 52 + 22))
                  : Math.round(reg.intensity * 40);

              return (
                <path
                  key={reg.id}
                  d={reg.d}
                  onClick={() => handleRegionClick(reg.id)}
                  onMouseEnter={() => setHoveredId(reg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className="cursor-pointer"
                  style={{
                    fill:
                      reg.count > 0 || picked
                        ? `color-mix(in oklch, var(--accent) ${fillPct}%, var(--bg-surface))`
                        : 'color-mix(in oklch, var(--bg-surface) 92%, var(--bg-canvas))',
                    stroke: picked ? 'var(--accent)' : isHov ? 'var(--accent-hover)' : 'none',
                    strokeWidth: (picked ? 1.8 : isHov ? 1.3 : 0) * invScale,
                    transition: 'fill 160ms ease',
                  }}
                />
              );
            })}
          </g>

          {/* 3. 정밀 내부 시도 경계선 + 외곽 해안선 시안 글로우 */}
          <path
            d={geoModel.innerMesh}
            fill="none"
            stroke="var(--border-strong)"
            strokeOpacity="0.65"
            strokeWidth={0.75 * invScale}
            strokeLinejoin="round"
            className="pointer-events-none"
          />
          <path
            d={geoModel.outerMesh}
            fill="none"
            stroke="var(--accent)"
            strokeOpacity="0.58"
            strokeWidth={1.15 * invScale}
            strokeLinejoin="round"
            filter="url(#kr-coast-glow)"
            className="pointer-events-none"
          />

          {/* 선택된 지역 외곽선 재강조 (최상위 레이어) */}
          {enriched.regions
            .filter((r) => isSelected(r.id))
            .map((reg) => (
              <path
                key={`sel-${reg.id}`}
                d={reg.d}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={1.9 * invScale}
                strokeLinejoin="round"
                className="pointer-events-none"
              />
            ))}

          {/* 4. 교육부(MOE) ↔ 세종 청사 & 주요 선택/핫스팟 지역 데이터 빔 */}
          <g className="pointer-events-none">
            <path
              d={`M ${MOE_BEACON.x} ${MOE_BEACON.y} Q ${(MOE_BEACON.x + geoModel.hubX) * 0.5 + 16} ${MOE_BEACON.y + 42} ${geoModel.hubX} ${geoModel.hubY}`}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.48"
              strokeWidth={1.1 * invScale}
              strokeDasharray="4 5"
              className={!calmMode ? 'hud-dash-stream' : undefined}
            />
            {beamTargets.map((target) => {
              const mx = (geoModel.hubX + target.px) * 0.5;
              const my = (geoModel.hubY + target.py) * 0.5 - 18;
              return (
                <path
                  key={`beam-${target.id}`}
                  d={`M ${geoModel.hubX} ${geoModel.hubY} Q ${mx} ${my} ${target.px} ${target.py}`}
                  fill="none"
                  stroke={target.high > 0 ? 'var(--status-alert)' : 'var(--signal)'}
                  strokeOpacity="0.42"
                  strokeWidth={1 * invScale}
                  strokeDasharray="3 5"
                  className={!calmMode ? 'hud-dash-stream' : undefined}
                />
              );
            })}
          </g>

          {/* 5. 실제 시도청 위치 핀 + 핫스팟 레이더 핑 + 겹침 없는 전술 라벨 필 */}
          {enriched.regions.map((reg) => {
            const picked = isSelected(reg.id);
            const isHov = hoveredId === reg.id;
            const dotColor = picked
              ? 'var(--accent)'
              : reg.high > 0
                ? 'var(--status-alert)'
                : reg.count > 0
                  ? 'var(--signal)'
                  : 'var(--text-dim)';

            const textStr = reg.count > 0 ? `${reg.shortLabel} ${reg.count}` : reg.shortLabel;
            const pillW = Math.max(40, textStr.length * 6.8 + 14) * invScale;
            const pillH = 16.5 * invScale;

            return (
              <g
                key={`pin-${reg.id}`}
                onClick={() => handleRegionClick(reg.id)}
                onMouseEnter={() => setHoveredId(reg.id)}
                onMouseLeave={() => setHoveredId(null)}
                className="cursor-pointer"
              >
                {/* 지시선 (밀집 광역시 전용) */}
                {reg.leader && (
                  <line
                    x1={reg.px}
                    y1={reg.py}
                    x2={reg.lx}
                    y2={reg.ly}
                    stroke={picked || isHov ? 'var(--accent)' : 'var(--border-strong)'}
                    strokeOpacity={picked || isHov ? 0.9 : 0.65}
                    strokeWidth={0.85 * invScale}
                  />
                )}

                {/* 레이더 핑 링 */}
                {(reg.isHotspot || picked) && (
                  <circle
                    cx={reg.px}
                    cy={reg.py}
                    r={(picked ? 8.5 : 6.5) * invScale}
                    fill="none"
                    stroke={reg.high > 0 ? 'var(--status-alert)' : 'var(--accent)'}
                    strokeWidth={1.25 * invScale}
                    className={!calmMode ? 'hud-radar-ring' : undefined}
                  />
                )}

                {/* 실제 지리 좌표 핀 도트 */}
                <circle
                  cx={reg.px}
                  cy={reg.py}
                  r={(picked ? 3.8 : reg.count > 0 ? 2.8 : 1.9) * invScale}
                  fill={dotColor}
                  stroke="var(--bg-void)"
                  strokeWidth={0.9 * invScale}
                />

                {/* 초압축 글래스 라벨 필 (겹침 Zero) */}
                <g transform={`translate(${reg.lx}, ${reg.ly})`}>
                  <rect
                    x={-pillW * 0.5}
                    y={-pillH * 0.5}
                    width={pillW}
                    height={pillH}
                    rx={4.5 * invScale}
                    style={{
                      fill: picked
                        ? 'color-mix(in oklch, var(--accent) 24%, var(--bg-void))'
                        : 'color-mix(in oklch, var(--bg-void) 86%, transparent)',
                      stroke: picked
                        ? 'var(--accent)'
                        : isHov
                          ? 'var(--accent-border)'
                          : 'var(--border-default)',
                      strokeWidth: (picked ? 1.15 : 0.75) * invScale,
                    }}
                  />
                  <text
                    x="0"
                    y={0.8 * invScale}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="pointer-events-none font-sans tabular-nums"
                    style={{
                      fontSize: `${9.2 * invScale}px`,
                      fontWeight: picked || isHov ? 700 : 600,
                      fill: picked || isHov ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {reg.shortLabel}
                    {reg.count > 0 && (
                      <tspan
                        className="font-mono"
                        style={{
                          fill: picked ? 'var(--accent)' : 'var(--signal)',
                          fontWeight: 700,
                        }}
                      >
                        {' '}
                        {reg.count}
                      </tspan>
                    )}
                  </text>
                </g>
              </g>
            );
          })}

          {/* 6. 동해 상단 교육부(MOE · 전국/중앙) 오비탈 허브 비콘 */}
          <g
            transform={`translate(${MOE_BEACON.x}, ${MOE_BEACON.y})`}
            onClick={() => handleRegionClick('전국/중앙')}
            onMouseEnter={() => setHoveredId('전국/중앙')}
            onMouseLeave={() => setHoveredId(null)}
            className="cursor-pointer"
          >
            <circle
              r={27 * invScale}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.45"
              strokeWidth={1.1 * invScale}
              strokeDasharray="3 5"
              className={!calmMode ? 'hud-spin-slow' : undefined}
            />
            <circle
              r={20.5 * invScale}
              style={{
                fill: isSelected('전국/중앙')
                  ? 'var(--accent-soft)'
                  : 'var(--bg-glass-strong)',
                stroke: isSelected('전국/중앙') ? 'var(--accent)' : 'var(--accent-border)',
                strokeWidth: (isSelected('전국/중앙') ? 1.8 : 1.1) * invScale,
              }}
            />
            <text
              y={-3.5 * invScale}
              textAnchor="middle"
              className="font-mono"
              style={{ fontSize: `${8.5 * invScale}px`, fontWeight: 700, fill: 'var(--accent)' }}
            >
              MOE
            </text>
            <text
              y={9 * invScale}
              textAnchor="middle"
              className="font-mono tabular-nums"
              style={{
                fontSize: `${10.5 * invScale}px`,
                fontWeight: 800,
                fill: 'var(--text-primary)',
              }}
            >
              {enriched.centralCount}
            </text>
          </g>
        </g>
      </svg>

      {/* 호버 실시간 지리좌표 · 텔레메트리 카드 */}
      {activeHoverObj && (
        <div className="pointer-events-none absolute bottom-3 right-3 z-20 rounded-[10px] border border-[var(--accent-border)] bg-[var(--bg-glass-strong)] px-3 py-2 backdrop-blur-xl shadow-[var(--shadow-md)]">
          <div className="flex items-center gap-2">
            <span className="hud-mono-label text-[var(--accent)]">{activeHoverObj.code}</span>
            <span className="text-[12.5px] font-bold text-[var(--text-primary)]">
              {activeHoverObj.label}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2.5 font-mono text-[10.5px] tabular-nums text-[var(--text-secondary)]">
            <span>{activeHoverObj.count}건</span>
            {activeHoverObj.high > 0 && (
              <span className="text-[var(--status-alert)]">HIGH {activeHoverObj.high}</span>
            )}
            <span className="text-[var(--text-dim)]">
              {formatCoordinates(activeHoverObj.coords[0], activeHoverObj.coords[1])}
            </span>
          </div>
        </div>
      )}

      {/* 좌하단 지도 투영 텔레메트리 배지 */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden sm:inline-flex items-center gap-2 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-2.5 py-1 font-mono text-[9.5px] text-[var(--text-dim)] backdrop-blur-md">
        <span>KOSTAT 16-PROVINCE MERCATOR</span>
        <span>·</span>
        <span>{Math.round(transform.k * 100)}%</span>
      </div>
    </div>
  );
}
