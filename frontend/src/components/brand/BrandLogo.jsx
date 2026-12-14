import React, { useId } from 'react';
import { cn } from '../../lib/cn';

/**
 * K-EPASS 통합 브랜드 심볼 ("K-Beacon Prism")
 * - 좌측 아카이브 스파인 + 우측 28채널 수렴/확산 K 프리즘 + 실시간 에메랄드 시그널 노드
 * - variant="default" (풀컬러 그라데이션) | "mono" (A4 공문 인쇄용 고대비 단색)
 */
export function BrandMark({ size = 30, variant = 'default', className, isLive = false }) {
  const uid = useId().replace(/:/g, '');
  const isMono = variant === 'mono';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      {!isMono && (
        <defs>
          <linearGradient id={`ke-bg-${uid}`} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#16294F" />
            <stop offset="55%" stopColor="#1E3B70" />
            <stop offset="100%" stopColor="#26529A" />
          </linearGradient>
          <linearGradient id={`ke-rim-${uid}`} x1="16" y1="0" x2="16" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#091224" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id={`ke-wing-${uid}`} x1="13" y1="16" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#B8D4FA" stopOpacity="0.88" />
          </linearGradient>
        </defs>
      )}

      {/* Squircle Base */}
      <rect
        width="32"
        height="32"
        rx="8.5"
        fill={isMono ? '#17191C' : `url(#ke-bg-${uid})`}
      />

      {/* Subtle Prism Facet */}
      {!isMono && (
        <path
          d="M12.6 16L22.6 8.6L25 16L22.6 23.4L12.6 16Z"
          fill="#60A5FA"
          fillOpacity="0.14"
        />
      )}

      {/* Outer Optical Highlight Rim */}
      {!isMono && (
        <rect
          x="0.75"
          y="0.75"
          width="30.5"
          height="30.5"
          rx="7.75"
          stroke={`url(#ke-rim-${uid})`}
          strokeWidth="1.1"
        />
      )}

      {/* Left Archive Spine */}
      <rect x="7.5" y="7.5" width="3.3" height="17" rx="1.65" fill="#FFFFFF" />

      {/* Lower Wing */}
      <path
        d="M13.3 16L22.4 23.2"
        stroke={isMono ? '#E5E7EB' : `url(#ke-wing-${uid})`}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Upper Wing */}
      <path
        d="M13.3 16L21.3 9.7"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Center Prism Connector */}
      <circle cx="13.3" cy="16" r="1.45" fill="#FFFFFF" />

      {/* Live Policy Beacon Dot */}
      {!isMono && (
        <circle
          cx="23.6"
          cy="8.6"
          r={isLive ? '4.7' : '4.1'}
          fill="#34D399"
          fillOpacity={isLive ? '0.36' : '0.24'}
          className={isLive ? 'animate-pulse' : undefined}
        />
      )}
      <circle
        cx="23.6"
        cy="8.6"
        r="2.35"
        fill={isMono ? '#FFFFFF' : '#34D399'}
      />
    </svg>
  );
}

/**
 * K-EPASS 로고 락업 (심볼 + 워드마크 + 서브라벨)
 */
export default function BrandLogo({
  compact = false,
  variant = 'default',
  size = 30,
  isLive = false,
  className,
}) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <BrandMark
        size={size}
        variant={variant}
        isLive={isLive}
        className="transition-transform duration-200 group-hover:scale-[1.04]"
      />
      <span className="inline-flex items-center gap-2">
        <span className="text-[15.5px] font-extrabold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
          K-EPASS
        </span>
        {!compact && (
          <>
            <span
              className="h-3.5 w-px bg-[var(--border-strong)] opacity-75"
              aria-hidden="true"
            />
            <span className="text-[13px] font-medium tracking-[-0.02em] text-[var(--text-secondary)] leading-none">
              교육정책
            </span>
          </>
        )}
      </span>
    </span>
  );
}
