import React, { useMemo, useState } from 'react';
import { Play, Pause, RotateCcw, Calendar } from 'lucide-react';
import { cn } from '../../lib/cn';

const RANGE_CHIPS = [
  { label: '7D', value: 7 },
  { label: '30D', value: 30 },
  { label: '90D', value: 90 },
  { label: 'ALL', value: null },
];

/**
 * 지도 하단 통합 시계열 파형 & 미션 타임라인 플레이백 스크러버.
 * - 일별 정책 발행량 글로우 영역/막대 파형을 표시하고, 재생(PLAY) 또는 클릭 시 지도 확산을 시간순 재현합니다.
 */
export default function TimelineScrubber({
  timeline = [],
  selectedDaysAgo = null,
  onSelectDaysAgo,
  activeDate = null,
  onSelectDate,
  isPlaying = false,
  onTogglePlay,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const safeTimeline = useMemo(() => {
    if (!Array.isArray(timeline) || timeline.length === 0) return [];
    return timeline.slice(-28);
  }, [timeline]);

  const maxCount = useMemo(
    () => Math.max(...safeTimeline.map((pt) => pt.count || 0), 1),
    [safeTimeline]
  );

  const activeIndex = useMemo(() => {
    if (!activeDate || safeTimeline.length === 0) return safeTimeline.length - 1;
    const idx = safeTimeline.findIndex((pt) => pt.date === activeDate);
    return idx >= 0 ? idx : safeTimeline.length - 1;
  }, [activeDate, safeTimeline]);

  const svgPath = useMemo(() => {
    if (safeTimeline.length < 2) return { line: '', area: '' };
    const w = 420;
    const h = 34;
    const pts = safeTimeline.map((pt, i) => {
      const x = (i / (safeTimeline.length - 1)) * w;
      const y = h - 3 - ((pt.count || 0) / maxCount) * (h - 8);
      return [x, y];
    });
    const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const area = `${line} L${w},${h} L0,${h} Z`;
    return { line, area };
  }, [safeTimeline, maxCount]);

  const displayPoint =
    hoverIdx !== null && safeTimeline[hoverIdx]
      ? safeTimeline[hoverIdx]
      : activeDate && safeTimeline[activeIndex]
        ? safeTimeline[activeIndex]
        : safeTimeline[safeTimeline.length - 1];

  return (
    <div className="hud-panel pointer-events-auto flex flex-col gap-1.5 rounded-[12px] px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={safeTimeline.length < 2}
            aria-label={isPlaying ? '타임라인 재생 일시정지' : '정책 확산 타임라인 재생'}
            className={cn(
              'inline-flex h-6.5 items-center gap-1 rounded-[7px] border px-2 font-mono text-[10.5px] font-bold transition-colors',
              isPlaying
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--text-inverse)]'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:text-[var(--accent)]'
            )}
          >
            {isPlaying ? <Pause size={10.5} /> : <Play size={10.5} />}
            <span>{isPlaying ? 'STOP' : 'REPLAY'}</span>
          </button>

          {activeDate && (
            <button
              type="button"
              onClick={() => onSelectDate && onSelectDate(null)}
              title="타임라인 필터 해제"
              className="inline-flex h-6 items-center gap-1 rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 font-mono text-[10px] font-semibold text-[var(--accent)]"
            >
              <RotateCcw size={9.5} />
              <span>{activeDate}까지</span>
            </button>
          )}

          <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
            <Calendar size={10.5} className="text-[var(--accent)]" />
            {displayPoint ? (
              <>
                <strong className="text-[var(--text-primary)]">{displayPoint.date}</strong>
                <span>· {displayPoint.count}건</span>
              </>
            ) : (
              <span>시계열 집계 대기</span>
            )}
          </span>
        </div>

        <div
          role="group"
          aria-label="관제 기간"
          className="inline-flex items-center gap-0.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
        >
          {RANGE_CHIPS.map((c) => {
            const active = selectedDaysAgo === c.value;
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => onSelectDaysAgo && onSelectDaysAgo(c.value)}
                className={cn(
                  'h-5.5 rounded-[5px] px-2 font-mono text-[10px] font-bold transition-colors',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 인터랙티브 파형 + 스크러버 막대 */}
      {safeTimeline.length > 0 && (
        <div
          className="relative h-9 w-full select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* 배경 SVG 글로우 에어리어 파형 */}
          <svg
            viewBox="0 0 420 34"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ke-wave-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {svgPath.area && <path d={svgPath.area} fill="url(#ke-wave-fill)" />}
            {svgPath.line && (
              <path
                d={svgPath.line}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            )}
          </svg>

          {/* 클릭·호버 가능한 일별 바 트랙 */}
          <div className="relative z-10 flex h-full items-end gap-[2px]">
            {safeTimeline.map((pt, idx) => {
              const pct = Math.max(12, Math.round(((pt.count || 0) / maxCount) * 100));
              const isSelected = activeDate && idx <= activeIndex;
              const isCursor = activeDate && idx === activeIndex;
              const isHovered = hoverIdx === idx;
              return (
                <button
                  key={pt.date}
                  type="button"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onFocus={() => setHoverIdx(idx)}
                  onClick={() => onSelectDate && onSelectDate(pt.date === activeDate ? null : pt.date)}
                  aria-label={`${pt.date}: ${pt.count}건`}
                  className="group relative flex h-full flex-1 items-end justify-center"
                >
                  <span
                    className={cn(
                      'w-full rounded-t-[2px] transition-all duration-120',
                      isCursor || isHovered
                        ? 'bg-[var(--signal)]'
                        : isSelected
                          ? 'bg-[var(--accent)]/65'
                          : 'bg-[var(--accent)]/22 group-hover:bg-[var(--accent)]/55'
                    )}
                    style={{ height: `${pct}%` }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
