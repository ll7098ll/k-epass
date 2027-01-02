import React, { useMemo, useState } from 'react';
import { KOREA_MAP_REGIONS, CENTRAL_GOV_ANCHOR } from '../../constants/koreaMapPaths';
import { cn } from '../../lib/cn';

/**
 * 대한민국 16개 시도 + 교육부 중앙 전술 SVG 맵 (Option A Tactical Minimal HUD)
 * - 시도별 정책 밀도에 따라 Ice Cyan 히트 글로우 강도 자동 조절
 * - 상위 3개 핫스팟 지역에 레이더 핑 파동
 * - 클릭 시 지역 락온 또는 비교 슬롯 토글
 */
export default function KoreaTacticalMap({
  regionCounts = {},
  highCounts = {},
  selectedRegions = [],
  activeRegion = null,
  onSelectRegion,
  calmMode = false,
  className,
}) {
  const [hovered, setHovered] = useState(null);

  const enriched = useMemo(() => {
    const counts = KOREA_MAP_REGIONS.map((r) => {
      const count = Number(regionCounts[r.id] || 0);
      const high = Number(highCounts[r.id] || 0);
      return { ...r, count, high };
    });
    const maxCount = Math.max(...counts.map((c) => c.count), 1);
    const ranked = [...counts].sort((a, b) => b.count - a.count);
    const hotspotIds = new Set(ranked.slice(0, 3).filter((x) => x.count > 0).map((x) => x.id));
    return {
      regions: counts.map((c) => ({
        ...c,
        intensity: c.count > 0 ? Math.max(0.16, c.count / maxCount) : 0,
        isHotspot: hotspotIds.has(c.id),
      })),
      maxCount,
      centralCount: Number(regionCounts['전국/중앙'] || 0),
    };
  }, [regionCounts, highCounts]);

  const activeHoverObj = useMemo(() => {
    if (!hovered) return null;
    if (hovered === '전국/중앙') {
      return {
        ...CENTRAL_GOV_ANCHOR,
        count: enriched.centralCount,
        high: Number(highCounts['전국/중앙'] || 0),
      };
    }
    return enriched.regions.find((r) => r.id === hovered) || null;
  }, [hovered, enriched, highCounts]);

  const isSelected = (id) =>
    activeRegion === id || (Array.isArray(selectedRegions) && selectedRegions.includes(id));

  return (
    <div
      className={cn(
        'hud-grid-bg relative flex h-full w-full items-center justify-center overflow-hidden select-none',
        className
      )}
    >
      <svg
        viewBox="0 0 420 520"
        className="h-full max-h-[680px] w-full max-w-[520px] p-3"
        role="img"
        aria-label="대한민국 16개 시도교육청 교육정책 전술 지도"
      >
        <defs>
          <radialGradient id="kr-map-glow" cx="50%" cy="46%" r="52%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 미세 전술 레이더 원형 가이드 */}
        <circle cx="215" cy="252" r="210" fill="url(#kr-map-glow)" />
        <g stroke="var(--border-strong)" strokeOpacity="0.28" fill="none" strokeDasharray="3 6">
          <circle cx="215" cy="252" r="108" strokeWidth="0.8" />
          <circle cx="215" cy="252" r="186" strokeWidth="0.8" />
          <line x1="20" y1="252" x2="410" y2="252" strokeWidth="0.6" />
          <line x1="215" y1="16" x2="215" y2="504" strokeWidth="0.6" />
        </g>

        {/* 중앙·교육부 ↔ 세종/서울 연결 데이터 빔 */}
        <path
          d={`M ${CENTRAL_GOV_ANCHOR.cx} ${CENTRAL_GOV_ANCHOR.cy} Q 260 80 173 215`}
          fill="none"
          stroke="var(--accent)"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeDasharray="4 5"
          className={!calmMode ? 'hud-dash-stream' : undefined}
        />

        {/* 16개 시도 폴리곤 */}
        {enriched.regions.map((reg) => {
          const picked = isSelected(reg.id);
          const isHov = hovered === reg.id;
          const fillAlpha = picked
            ? 0.52
            : isHov
              ? Math.min(0.6, reg.intensity * 0.55 + 0.18)
              : reg.intensity * 0.42;

          return (
            <g
              key={reg.id}
              onClick={() => onSelectRegion && onSelectRegion(reg.id)}
              onMouseEnter={() => setHovered(reg.id)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer"
            >
              <path
                d={reg.d}
                style={{
                  fill:
                    reg.count > 0 || picked
                      ? `color-mix(in oklch, var(--accent) ${Math.round(fillAlpha * 100)}%, var(--bg-surface))`
                      : 'var(--bg-surface)',
                  stroke: picked
                    ? 'var(--accent)'
                    : isHov
                      ? 'var(--accent-hover)'
                      : 'var(--border-strong)',
                  strokeWidth: picked ? 1.9 : isHov ? 1.5 : 0.9,
                  transition: 'fill 180ms ease, stroke 160ms ease',
                }}
              />

              {/* 상위 핫스팟 또는 선택 지역 레이더 핑 */}
              {(reg.isHotspot || picked) && (
                <circle
                  cx={reg.cx}
                  cy={reg.cy}
                  r={picked ? 8 : 6}
                  fill="none"
                  stroke={reg.high > 0 ? 'var(--status-alert)' : 'var(--accent)'}
                  strokeWidth="1.3"
                  className={!calmMode ? 'hud-radar-ring' : undefined}
                />
              )}

              {/* 중심 텔레메트리 도트 */}
              <circle
                cx={reg.cx}
                cy={reg.cy}
                r={picked ? 4 : reg.count > 0 ? 2.6 : 1.6}
                fill={
                  picked
                    ? 'var(--accent)'
                    : reg.high > 0
                      ? 'var(--status-alert)'
                      : reg.count > 0
                        ? 'var(--signal)'
                        : 'var(--text-dim)'
                }
              />

              {/* 초압축 라벨 + 건수 */}
              <text
                x={reg.cx}
                y={reg.cy + 12}
                textAnchor="middle"
                className="pointer-events-none font-sans"
                style={{
                  fontSize: reg.id === '서울' || reg.id === '세종' || reg.id === '대전' ? '9px' : '10px',
                  fontWeight: picked || isHov ? 700 : 600,
                  fill: picked || isHov ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {reg.id === '광주·전남' ? '광주·전남' : reg.label}
                {reg.count > 0 ? ` ${reg.count}` : ''}
              </text>
            </g>
          );
        })}

        {/* 중앙·교육부 (전국/중앙) 궤도 허브 노드 */}
        <g
          transform={`translate(${CENTRAL_GOV_ANCHOR.cx}, ${CENTRAL_GOV_ANCHOR.cy})`}
          onClick={() => onSelectRegion && onSelectRegion('전국/중앙')}
          onMouseEnter={() => setHovered('전국/중앙')}
          onMouseLeave={() => setHovered(null)}
          className="cursor-pointer"
        >
          <circle
            r="26"
            fill="none"
            stroke="var(--accent)"
            strokeOpacity="0.45"
            strokeWidth="1.2"
            strokeDasharray="3 5"
            className={!calmMode ? 'hud-spin-slow' : undefined}
          />
          <circle
            r="20"
            style={{
              fill: isSelected('전국/중앙')
                ? 'var(--accent-soft)'
                : 'var(--bg-glass-strong)',
              stroke: isSelected('전국/중앙') ? 'var(--accent)' : 'var(--accent-border)',
              strokeWidth: isSelected('전국/중앙') ? 1.8 : 1.1,
            }}
          />
          <text
            y="-2"
            textAnchor="middle"
            className="font-mono"
            style={{ fontSize: '9px', fontWeight: 700, fill: 'var(--accent)' }}
          >
            MOE
          </text>
          <text
            y="10"
            textAnchor="middle"
            className="font-mono tabular-nums"
            style={{ fontSize: '10.5px', fontWeight: 800, fill: 'var(--text-primary)' }}
          >
            {enriched.centralCount}
          </text>
        </g>
      </svg>

      {/* 호버 마이크로 텔레메트리 카드 */}
      {activeHoverObj && (
        <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-[10px] border border-[var(--accent-border)] bg-[var(--bg-glass-strong)] px-3 py-2 backdrop-blur-xl shadow-[var(--shadow-md)]">
          <div className="flex items-center gap-2">
            <span className="hud-mono-label text-[var(--accent)]">{activeHoverObj.short}</span>
            <span className="text-[12.5px] font-bold text-[var(--text-primary)]">
              {activeHoverObj.label}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            <span>{activeHoverObj.count}건</span>
            {activeHoverObj.high > 0 && (
              <span className="text-[var(--status-alert)]">HIGH {activeHoverObj.high}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
