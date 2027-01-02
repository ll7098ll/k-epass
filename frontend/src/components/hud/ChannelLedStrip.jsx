import React, { useMemo, useState } from 'react';
import { cn } from '../../lib/cn';

/**
 * 42개 수집 채널 실시간 LED 매트릭스
 * - variant="strip": 상단 텔레메트리 헤더용 초압축 2×21 마이크로 LED 바
 * - variant="grid": 수집 제어 센터용 6×7 인터랙티브 채널 헬스 매트릭스
 */
export default function ChannelLedStrip({
  channelHealth = null,
  totalChannels = 42,
  isCollecting = false,
  scannedSources = 0,
  variant = 'strip',
  onClick,
  className,
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const hasMonitored =
    (Array.isArray(channelHealth?.channels) && channelHealth.channels.length > 0) ||
    (channelHealth?.monitored_count || 0) > 0 ||
    (channelHealth?.healthy_count || 0) > 0 ||
    (channelHealth?.warning_count || 0) > 0 ||
    (channelHealth?.error_count || 0) > 0;

  const slots = useMemo(() => {
    const list = Array.isArray(channelHealth?.channels) ? channelHealth.channels : [];
    const total = Math.max(totalChannels, list.length, 42);
    return Array.from({ length: total }, (_, idx) => {
      const ch = list[idx] || null;
      let level = 'idle';
      if (ch) {
        level = ch.health_level || 'healthy';
      } else if (idx < (channelHealth?.healthy_count || 0)) {
        level = 'healthy';
      } else if (idx < (channelHealth?.healthy_count || 0) + (channelHealth?.warning_count || 0)) {
        level = 'warning';
      } else if (
        idx <
        (channelHealth?.healthy_count || 0) +
          (channelHealth?.warning_count || 0) +
          (channelHealth?.error_count || 0)
      ) {
        level = 'error';
      } else if (!hasMonitored) {
        level = 'idle';
      }
      return {
        idx,
        source_name: ch?.source_name || `CH-${String(idx + 1).padStart(2, '0')}`,
        health_level: level,
        success_rate: ch?.success_rate ?? (hasMonitored ? 100 : null),
        last_latency_ms: ch?.last_latency_ms ?? null,
      };
    });
  }, [channelHealth, totalChannels, hasMonitored]);

  const colorFor = (level, isScanningSlot) => {
    if (isScanningSlot) return 'var(--accent)';
    if (level === 'error') return 'var(--status-alert)';
    if (level === 'warning') return 'var(--status-warm)';
    if (level === 'healthy') return 'var(--signal)';
    return 'var(--text-dim)';
  };

  if (variant === 'grid') {
    const hovered = hoveredIdx !== null ? slots[hoveredIdx] : null;
    return (
      <div className={cn('flex flex-col gap-2', className)}>
        <div className="grid grid-cols-7 sm:grid-cols-14 gap-1.5">
          {slots.map((slot) => {
            const scanning = isCollecting && slot.idx < scannedSources;
            const activeLead = isCollecting && slot.idx === Math.max(0, scannedSources - 1);
            const col = colorFor(slot.health_level, scanning);
            return (
              <button
                key={slot.idx}
                type="button"
                onMouseEnter={() => setHoveredIdx(slot.idx)}
                onFocus={() => setHoveredIdx(slot.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                aria-label={`${slot.source_name} ${slot.health_level}`}
                className={cn(
                  'relative h-6 rounded-[5px] border transition-transform duration-120 hover:scale-110',
                  activeLead ? 'border-[var(--accent)] ring-2 ring-[var(--accent-ring)]' : 'border-[var(--border-subtle)]'
                )}
                style={{
                  backgroundColor: `color-mix(in oklch, ${col} ${scanning ? 34 : 18}%, var(--bg-canvas))`,
                }}
              >
                <span
                  className={cn(
                    'mx-auto block h-1.5 w-1.5 rounded-full',
                    activeLead && 'hud-breathe'
                  )}
                  style={{ backgroundColor: col }}
                />
              </button>
            );
          })}
        </div>

        <div className="flex h-7 items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-void)]/70 px-2.5 font-mono text-[11px] tabular-nums">
          {hovered ? (
            <>
              <span className="truncate font-sans text-[11.5px] font-semibold text-[var(--text-primary)]">
                {hovered.source_name}
              </span>
              <span className="flex shrink-0 items-center gap-2 text-[var(--text-muted)]">
                <span style={{ color: colorFor(hovered.health_level, false) }}>
                  {hovered.success_rate !== null ? `${hovered.success_rate}%` : 'STANDBY'}
                </span>
                {hovered.last_latency_ms !== null && <span>{hovered.last_latency_ms}ms</span>}
              </span>
            </>
          ) : (
            <>
              <span className="text-[var(--text-muted)]">
                42 CHANNELS · HOVER NODE TO INSPECT
              </span>
              {hasMonitored ? (
                <span className="text-[var(--signal)]">
                  OK {channelHealth?.healthy_count ?? 0}
                </span>
              ) : (
                <span className="text-[var(--text-muted)]">STANDBY {slots.length}</span>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // Compact header strip (2 rows × 21 bars)
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="42개 수집 채널 상태 및 관제 센터 열기"
      className={cn(
        'group hidden lg:inline-flex items-center gap-2 h-7.5 rounded-[8px] px-2',
        'border border-[var(--border-default)] bg-[var(--bg-surface)]/80',
        'transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-elevated)]',
        className
      )}
    >
      <span className="grid grid-cols-21 gap-[2px]" aria-hidden="true">
        {slots.slice(0, 42).map((slot) => {
          const scanning = isCollecting && slot.idx < scannedSources;
          const col = colorFor(slot.health_level, scanning);
          return (
            <span
              key={slot.idx}
              className="block h-[5px] w-[2.5px] rounded-[1px] transition-opacity"
              style={{
                backgroundColor: col,
                opacity: scanning ? 1 : slot.health_level === 'healthy' ? 0.65 : 0.95,
              }}
            />
          );
        })}
      </span>
      <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)] tabular-nums group-hover:text-[var(--text-primary)]">
        {isCollecting ? `${scannedSources}/42` : '42CH'}
      </span>
    </button>
  );
}
