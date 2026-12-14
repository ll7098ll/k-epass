import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full font-semibold leading-none tracking-[-0.01em] whitespace-nowrap select-none',
  {
    variants: {
      variant: {
        neutral: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]',
        accent: 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]',
        signal: 'bg-[var(--signal-soft)] text-[var(--signal)] border border-[color-mix(in_oklch,var(--signal)_28%,transparent)]',
        ok: 'bg-[var(--status-ok-soft)] text-[var(--status-ok)] border border-[color-mix(in_oklch,var(--status-ok)_28%,transparent)]',
        alert: 'bg-[var(--status-alert-soft)] text-[var(--status-alert)] border border-[color-mix(in_oklch,var(--status-alert)_28%,transparent)]',
        warm: 'bg-[var(--status-warm-soft)] text-[var(--status-warm)] border border-[color-mix(in_oklch,var(--status-warm)_28%,transparent)]',
        outline: 'bg-transparent text-[var(--text-muted)] border border-[var(--border-default)]',
      },
      size: {
        xs: 'px-2 py-0.5 text-[10.5px]',
        sm: 'px-2.5 py-1 text-[11.5px]',
        md: 'px-3 py-1 text-[12px]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
      size: 'sm',
    },
  }
);

export function Badge({ variant, size, className, style, children, ...props }) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} style={style} {...props}>
      {children}
    </span>
  );
}

/**
 * 12대 교육정책 분야용 OKLCH 자동 틴팅 배지
 * color-mix(in oklch, var(--cat-*) 12%, transparent)로 라이트/다크 모두 선명한 대비 유지
 */
export function CategoryBadge({ label, colorVar = 'var(--accent)', className, dot = true }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold leading-none tracking-[-0.01em] whitespace-nowrap',
        className
      )}
      style={{
        color: colorVar,
        backgroundColor: `color-mix(in oklch, ${colorVar} 11%, transparent)`,
        border: `1px solid color-mix(in oklch, ${colorVar} 24%, transparent)`,
      }}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 rounded-full shrink-0"
          style={{ backgroundColor: colorVar }}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
}
