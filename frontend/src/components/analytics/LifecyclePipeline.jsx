import React from 'react';
import { Search, X } from 'lucide-react';
import OdometerNumber from '../hud/OdometerNumber';
import { Badge } from '../ui/Badge';
import { shortenSourceName } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

const PRESET_TOPICS = ['AI', '수능', '늘봄', '교원', '대학', '학교폭력', '교육과정'];

const STAGE_COLORS = {
  academic: 'var(--cat-global)',
  research: 'var(--cat-higher)',
  legislation: 'var(--status-alert)',
  press: 'var(--accent)',
  media: 'var(--status-warm)',
};

/**
 * Lens 3: 5단계 정책 생애주기 에너지 파이프라인 (학술 → 국책 → 입법 → 시행 → 언론)
 */
export default function LifecyclePipeline({
  lifecycleData,
  lifecycleKw,
  setLifecycleKw,
  onOpenPolicyById,
  calmMode = false,
}) {
  const lanes = lifecycleData?.lanes || [];
  const maxCount = Math.max(...lanes.map((l) => l.count || 1), 1);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5 pb-20 md:pb-4">
      {/* 1. 의제 퀵 칩 + 검색 */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setLifecycleKw('')}
            className={cn(
              'h-7 rounded-[7px] border px-2.5 text-[11.5px] font-medium transition-colors',
              !lifecycleKw
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            전체
          </button>
          {PRESET_TOPICS.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => setLifecycleKw(kw)}
              className={cn(
                'h-7 rounded-[7px] border px-2.5 text-[11.5px] font-medium transition-colors',
                lifecycleKw === kw
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              )}
            >
              #{kw}
            </button>
          ))}
        </div>

        <div className="flex h-7.5 items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5">
          <Search size={12.5} className="text-[var(--text-muted)]" />
          <input
            type="text"
            value={lifecycleKw}
            onChange={(e) => setLifecycleKw(e.target.value)}
            placeholder="의제 추적..."
            className="w-[150px] bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {lifecycleKw && (
            <button
              type="button"
              onClick={() => setLifecycleKw('')}
              aria-label="지우기"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {/* 2. 수평 5노드 에너지 파이프라인 SVG */}
      {lanes.length > 0 && (
        <div className="hud-grid-bg hud-corner-frame shrink-0 rounded-[12px] border border-[var(--border-default)] px-4 py-3">
          <div className="hud-mono-label text-[var(--accent)] mb-1">
            POLICY DIFFUSION PIPELINE {lifecycleKw ? `· #${lifecycleKw}` : ''}
          </div>
          <svg
            viewBox="0 0 900 108"
            className="h-[92px] w-full"
            role="img"
            aria-label="5단계 정책 확산 흐름도"
          >
            {lanes.map((lane, idx) => {
              const x = 90 + idx * 180;
              const y = 46;
              const col = STAGE_COLORS[lane.id] || 'var(--accent)';
              const ratio = (lane.count || 0) / maxCount;
              const nextLane = lanes[idx + 1];
              const nextX = 90 + (idx + 1) * 180;
              return (
                <g key={lane.id}>
                  {nextLane && (
                    <>
                      <line
                        x1={x + 28}
                        y1={y}
                        x2={nextX - 28}
                        y2={y}
                        stroke="var(--border-strong)"
                        strokeOpacity="0.45"
                        strokeWidth="2"
                      />
                      <line
                        x1={x + 28}
                        y1={y}
                        x2={nextX - 28}
                        y2={y}
                        stroke={col}
                        strokeOpacity={0.35 + ratio * 0.55}
                        strokeWidth={1.6 + ratio * 2.2}
                        strokeDasharray="8 8"
                        className={!calmMode ? 'hud-dash-stream' : undefined}
                      />
                    </>
                  )}

                  <circle
                    cx={x}
                    cy={y}
                    r="26"
                    fill="none"
                    stroke={col}
                    strokeOpacity="0.35"
                    strokeWidth="1.2"
                    strokeDasharray="3 5"
                    className={!calmMode ? 'hud-spin-slow' : undefined}
                  />
                  <circle
                    cx={x}
                    cy={y}
                    r="20"
                    fill="var(--bg-glass-strong)"
                    stroke={col}
                    strokeWidth="1.7"
                  />
                  <text
                    x={x}
                    y={y + 4}
                    textAnchor="middle"
                    className="font-mono tabular-nums"
                    style={{ fontSize: '12px', fontWeight: 800, fill: 'var(--text-primary)' }}
                  >
                    {lane.count}
                  </text>
                  <text
                    x={x}
                    y={y + 42}
                    textAnchor="middle"
                    className="font-sans"
                    style={{ fontSize: '11px', fontWeight: 700, fill: 'var(--text-secondary)' }}
                  >
                    {lane.step}. {lane.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* 3. 5단계 콤팩트 레인 카드 */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-5">
        {lanes.map((lane) => {
          const col = STAGE_COLORS[lane.id] || 'var(--accent)';
          return (
            <div
              key={lane.id}
              className="rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: col }}
                  />
                  <span className="truncate text-[12px] font-bold text-[var(--text-primary)]">
                    {lane.label}
                  </span>
                </span>
                <Badge variant="neutral" size="xs" className="font-mono">
                  <OdometerNumber value={lane.count} />
                </Badge>
              </div>

              <div className="flex flex-col gap-1.5">
                {lane.docs.length === 0 ? (
                  <p className="py-5 text-center font-mono text-[10.5px] text-[var(--text-dim)]">
                    NO SIGNAL
                  </p>
                ) : (
                  lane.docs.slice(0, 6).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                      className="hud-row rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-2 text-left"
                    >
                      <div className="flex items-center justify-between font-mono text-[9.5px] text-[var(--text-muted)]">
                        <span className="truncate font-sans font-semibold text-[var(--text-secondary)]">
                          {shortenSourceName(d.source_name)}
                        </span>
                        <span className="shrink-0">{d.published_date}</span>
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11.5px] font-medium leading-snug text-[var(--text-primary)]">
                        {d.title}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
