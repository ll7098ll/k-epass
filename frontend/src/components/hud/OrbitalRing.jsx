import React from 'react';
import { cn } from '../../lib/cn';

/**
 * 회전 오비탈 텔레메트리 링 (헤더 미니 28px ~ 수집 관제 대형 120px 공용)
 * - GPU compositor transform-only 회전 (.hud-spin-slow / .hud-spin-active)
 * - progress(0~1) 전달 시 실시간 진행률 아크 표시
 */
export default function OrbitalRing({
  size = 28,
  active = false,
  progress = null,
  color = 'var(--accent)',
  secondaryColor = 'var(--signal)',
  label = null,
  sublabel = null,
  className,
}) {
  const rOuter = 44;
  const rMid = 34;
  const rInner = 24;
  const circMid = 2 * Math.PI * rMid;
  const hasProgress = typeof progress === 'number' && !Number.isNaN(progress);
  const clamped = hasProgress ? Math.max(0.04, Math.min(1, progress)) : 0.35;

  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center select-none', className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="block overflow-visible"
      >
        {/* 최외곽 눈금 궤도 (시계 방향) */}
        <circle
          cx="50"
          cy="50"
          r={rOuter}
          stroke={color}
          strokeOpacity={active ? 0.55 : 0.28}
          strokeWidth={size < 40 ? 3.5 : 2.2}
          strokeDasharray="3 7"
          className={active ? 'hud-spin-active' : 'hud-spin-slow'}
        />

        {/* 중간 역회전 세그먼트 아크 */}
        <circle
          cx="50"
          cy="50"
          r={rMid}
          stroke="var(--border-strong)"
          strokeWidth={size < 40 ? 4 : 2.5}
          strokeOpacity="0.45"
        />
        <circle
          cx="50"
          cy="50"
          r={rMid}
          stroke={active ? color : secondaryColor}
          strokeWidth={size < 40 ? 4.5 : 3}
          strokeLinecap="round"
          strokeDasharray={`${circMid * clamped} ${circMid}`}
          transform="rotate(-90 50 50)"
          className={hasProgress ? 'transition-[stroke-dasharray] duration-300' : active ? 'hud-spin-active-ccw' : 'hud-spin-slow-ccw'}
        />

        {/* 내부 펄스 링 */}
        {size >= 44 && (
          <circle
            cx="50"
            cy="50"
            r={rInner}
            stroke={color}
            strokeOpacity={active ? 0.38 : 0.16}
            strokeWidth="1.4"
            strokeDasharray="10 6"
            className={active ? 'hud-spin-active' : 'hud-spin-slow'}
          />
        )}

        {/* 코어 비콘 */}
        {!label && (
          <>
            {active && (
              <circle
                cx="50"
                cy="50"
                r="11"
                fill={color}
                fillOpacity="0.28"
                className="hud-radar-ring"
              />
            )}
            <circle
              cx="50"
              cy="50"
              r={size < 40 ? 9 : 6.5}
              fill={active ? color : secondaryColor}
            />
          </>
        )}
      </svg>

      {label !== null && (
        <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
          <span
            className="font-mono font-bold text-[var(--text-primary)] tabular-nums"
            style={{ fontSize: size >= 96 ? 18 : size >= 56 ? 12 : 9 }}
          >
            {label}
          </span>
          {sublabel && size >= 80 && (
            <span className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              {sublabel}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
