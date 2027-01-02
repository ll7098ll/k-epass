import React from 'react';
import OdometerNumber from './OdometerNumber';
import { cn } from '../../lib/cn';

/**
 * 초압축 원형 아크 게이지 (240도 계기판)
 * - 텍스트 설명 없이 아이콘 + 롤링 숫자 + 1단어 마이크로 라벨로 상태 전달
 */
export default function ArcGauge({
  value = 0,
  max = 100,
  displayValue = null,
  unit = '',
  label = '',
  color = 'var(--accent)',
  icon: Icon = null,
  size = 46,
  onClick,
  active = false,
  className,
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.72; // ~260 deg open tactical arc
  const trackLen = circumference * arcFraction;
  const fillLen = Math.max(trackLen * 0.06, trackLen * ratio);

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'group inline-flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left transition-colors',
        'border border-[var(--border-default)] bg-[var(--bg-glass)] backdrop-blur-md',
        onClick && 'cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]/90',
        active && 'border-[var(--accent-border)] bg-[var(--accent-soft)]',
        className
      )}
    >
      <span
        className="relative inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke="var(--border-strong)"
            strokeOpacity="0.4"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${trackLen} ${circumference}`}
            transform="rotate(140 22 22)"
          />
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={`${fillLen} ${circumference}`}
            transform="rotate(140 22 22)"
            className="transition-[stroke-dasharray] duration-500 ease-out"
          />
        </svg>
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {Icon ? (
            <Icon size={14} style={{ color }} />
          ) : (
            <span className="font-mono text-[10.5px] font-bold text-[var(--text-primary)] tabular-nums">
              {Math.round(ratio * 100)}%
            </span>
          )}
        </span>
      </span>

      <span className="flex flex-col leading-tight min-w-0">
        <span className="flex items-baseline gap-1 font-mono text-[16px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
          {displayValue !== null ? (
            <span className="tabular-nums">{displayValue}</span>
          ) : (
            <OdometerNumber value={value} />
          )}
          {unit && <span className="text-[10.5px] font-medium text-[var(--text-muted)]">{unit}</span>}
        </span>
        {label && (
          <span className="hud-mono-label mt-0.5 truncate text-[var(--text-muted)]">
            {label}
          </span>
        )}
      </span>
    </Tag>
  );
}
