import React, { useMemo, useState } from 'react';
import { Clock, Calendar } from 'lucide-react';
import ArcGauge from '../hud/ArcGauge';
import { Badge } from '../ui/Badge';
import { shortenSourceName } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

function computeDaysDiff(dateStr, nowMs) {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  return Math.ceil((parsed - nowMs) / 86400000);
}

/**
 * Lens 4: 정책 일정 & D-Day 카운트다운 레이더
 */
export default function CalendarRadar({ calendarData, onOpenPolicyById }) {
  const [nowMs] = useState(() => Date.now());
  const events = useMemo(() => calendarData?.events || [], [calendarData]);

  const urgentDeadlines = useMemo(() => {
    return events
      .map((ev) => ({ ...ev, dday: computeDaysDiff(ev.date, nowMs) }))
      .filter((ev) => ev.kind === 'deadline' && ev.dday !== null && ev.dday >= -7)
      .sort((a, b) => a.dday - b.dday)
      .slice(0, 4);
  }, [events, nowMs]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5 pb-20 md:pb-4">
      {/* 1. 임박 마감 D-Day 카운트다운 아크 링 */}
      {urgentDeadlines.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4 shrink-0">
          {urgentDeadlines.map((ev, idx) => {
            const label =
              ev.dday === 0 ? 'D-DAY' : ev.dday > 0 ? `D-${ev.dday}` : `D+${Math.abs(ev.dday)}`;
            const urgencyRatio = Math.max(8, Math.min(100, 100 - Math.max(0, ev.dday) * 2.5));
            const color =
              ev.dday <= 7 ? 'var(--status-alert)' : ev.dday <= 21 ? 'var(--status-warm)' : 'var(--accent)';
            return (
              <button
                key={`${ev.doc_id}-u-${idx}`}
                type="button"
                onClick={() => onOpenPolicyById && onOpenPolicyById(ev.doc_id)}
                className="hud-row hud-corner-frame flex items-center gap-3 rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-surface)]/85 p-3 text-left"
              >
                <ArcGauge
                  value={urgencyRatio}
                  max={100}
                  displayValue={label}
                  icon={Clock}
                  color={color}
                  size={44}
                  className="!border-0 !bg-transparent !p-0 !backdrop-blur-none shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    {ev.date} · {shortenSourceName(ev.source_name)}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[12px] font-semibold leading-snug text-[var(--text-primary)]">
                    {ev.title}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 2. 시간축 텔레메트리 타임라인 */}
      <section className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
          <span className="inline-flex items-center gap-1.5 hud-mono-label text-[var(--accent)]">
            <Calendar size={12} />
            <span>SCHEDULE TIMELINE</span>
          </span>
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
            <Badge variant="alert" size="xs">
              DEADLINE {calendarData?.deadline_count ?? 0}
            </Badge>
            <Badge variant="neutral" size="xs">
              TOTAL {events.length}
            </Badge>
          </div>
        </div>

        {events.length === 0 ? (
          <div className="py-12 text-center font-mono text-[12px] text-[var(--text-muted)]">
            NO SCHEDULED EVENTS
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
            {events.slice(0, 32).map((ev, idx) => (
              <button
                key={`${ev.doc_id}-${ev.kind}-${idx}`}
                type="button"
                onClick={() => onOpenPolicyById && onOpenPolicyById(ev.doc_id)}
                className="hud-row flex items-center gap-3 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-3 py-2 text-left"
              >
                <div className="flex shrink-0 flex-col items-center rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-center font-mono tabular-nums min-w-[62px]">
                  <span className="text-[9px] text-[var(--text-muted)]">{ev.date.slice(0, 7)}</span>
                  <span className="text-[14px] font-extrabold text-[var(--text-primary)] leading-tight">
                    {ev.date.slice(8, 10) || '--'}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold',
                        ev.kind === 'deadline'
                          ? 'bg-[var(--status-alert-soft)] text-[var(--status-alert)]'
                          : ev.kind === 'legislation'
                            ? 'bg-[var(--signal-soft)] text-[var(--signal)]'
                            : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      )}
                    >
                      <Clock size={9} />
                      <span>{ev.label}</span>
                    </span>
                    <span className="truncate text-[11px] font-medium text-[var(--text-muted)]">
                      {shortenSourceName(ev.source_name)}
                    </span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {ev.title}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
