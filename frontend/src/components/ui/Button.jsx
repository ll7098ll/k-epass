import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium',
    'transition-[background-color,border-color,color,box-shadow,transform] duration-150',
    'select-none cursor-pointer disabled:pointer-events-none disabled:opacity-45',
    'active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: [
          'bg-[var(--accent)] text-white border border-[var(--accent)]',
          'shadow-[inset_0_1px_0_rgba(255,255,255,0.2),var(--shadow-xs)]',
          'hover:bg-[var(--accent-hover)] hover:border-[var(--accent-hover)]',
        ].join(' '),
        secondary: [
          'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-default)]',
          'shadow-[var(--shadow-xs)]',
          'hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]',
        ].join(' '),
        subtle: [
          'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-transparent',
          'hover:bg-[var(--bg-hover)] hover:border-[var(--border-default)]',
        ].join(' '),
        ghost: [
          'bg-transparent text-[var(--text-secondary)] border border-transparent',
          'hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
        ].join(' '),
        active: [
          'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-semibold',
          'hover:bg-[color-mix(in_oklch,var(--accent-soft)_75%,var(--accent)_15%)]',
        ].join(' '),
        danger: [
          'bg-[var(--bg-surface)] text-[var(--status-alert)] border border-[var(--border-default)]',
          'hover:bg-[var(--status-alert-soft)] hover:border-[var(--status-alert)]',
        ].join(' '),
        dangerSolid: [
          'bg-[var(--status-alert)] text-white border border-[var(--status-alert)]',
          'hover:opacity-90',
        ].join(' '),
      },
      size: {
        xs: 'h-7 px-2.5 text-[11.5px] rounded-[7px]',
        sm: 'h-8 px-3 text-[12.5px] rounded-[9px]',
        md: 'h-9 px-3.5 text-[13px] rounded-[10px]',
        lg: 'h-10 px-4 text-[13.5px] rounded-[11px]',
        iconXs: 'h-7 w-7 p-0 rounded-[7px]',
        iconSm: 'h-8 w-8 p-0 rounded-[9px]',
        icon: 'h-9 w-9 p-0 rounded-[10px]',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'sm',
    },
  }
);

export function Button({
  variant,
  size,
  className,
  type = 'button',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {children}
    </button>
  );
}
