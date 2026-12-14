import React from 'react';
import { Switch } from '@base-ui/react/switch';
import { Checkbox } from '@base-ui/react/checkbox';
import { Slider } from '@base-ui/react/slider';
import { Accordion } from '@base-ui/react/accordion';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * 접근성 Switch 토글 (Base UI Switch)
 */
export function AppSwitch({ checked, onCheckedChange, ariaLabel, size = 'md', disabled = false }) {
  const isSm = size === 'sm';
  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      disabled={disabled}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-150 cursor-pointer',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
        'disabled:opacity-45 disabled:cursor-not-allowed',
        checked
          ? 'bg-[var(--accent)] border-[var(--accent)]'
          : 'bg-[var(--bg-subtle)] border-[var(--border-strong)]',
        isSm ? 'h-5 w-9 p-0.5' : 'h-6 w-11 p-0.5'
      )}
    >
      <Switch.Thumb
        className={cn(
          'block rounded-full bg-white shadow-sm transition-transform duration-180 ease-out',
          isSm ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5',
          checked ? (isSm ? 'translate-x-4' : 'translate-x-5') : 'translate-x-0'
        )}
      />
    </Switch.Root>
  );
}

/**
 * 접근성 Checkbox (Base UI Checkbox)
 */
export function AppCheckbox({ checked, onCheckedChange, ariaLabel, className }) {
  return (
    <Checkbox.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      className={cn(
        'inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150 cursor-pointer',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
        checked
          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
          : 'bg-[var(--bg-surface)] border-[var(--border-strong)] hover:border-[var(--accent)]',
        className
      )}
    >
      <Checkbox.Indicator className="flex items-center justify-center">
        <Check size={11.5} strokeWidth={3} />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}

/**
 * 접근성 Slider (Base UI Slider — 물리력 & 타임랩스 슬라이더 대체)
 */
export function AppSlider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onValueChange,
  ariaLabel,
  className,
}) {
  return (
    <Slider.Root
      value={value}
      min={min}
      max={max}
      step={step}
      onValueChange={(val) => onValueChange && onValueChange(Array.isArray(val) ? val[0] : val)}
      className={cn('relative flex w-full touch-none select-none items-center py-1.5', className)}
    >
      <Slider.Control className="flex w-full items-center cursor-pointer">
        <Slider.Track className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <Slider.Indicator className="h-full rounded-full bg-[var(--accent)]" />
          <Slider.Thumb
            aria-label={ariaLabel}
            className={cn(
              'block h-3.5 w-3.5 rounded-full bg-[var(--bg-surface)] border-2 border-[var(--accent)]',
              'shadow-sm transition-transform duration-120 hover:scale-115',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
            )}
          />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}

/**
 * Base UI Accordion 컨테이너 + 섹션 (smooth height transition)
 */
export function AppAccordionRoot({ defaultValue = [], children, className }) {
  return (
    <Accordion.Root defaultValue={defaultValue} className={cn('divide-y divide-[var(--border-subtle)]', className)}>
      {children}
    </Accordion.Root>
  );
}

export function AppAccordionItem({ value, title, icon: Icon, children }) {
  return (
    <Accordion.Item value={value} className="group">
      <Accordion.Header className="m-0">
        <Accordion.Trigger
          className={cn(
            'flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-[12px] font-bold',
            'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
            'transition-colors cursor-pointer'
          )}
        >
          <span className="inline-flex items-center gap-2">
            {Icon && <Icon size={13} className="text-[var(--accent)]" />}
            <span>{title}</span>
          </span>
          <ChevronDown
            size={13}
            className="text-[var(--text-muted)] transition-transform duration-200 group-data-[open]:rotate-180"
          />
        </Accordion.Trigger>
      </Accordion.Header>
      <Accordion.Panel className="ui-accordion-panel">
        <div className="flex flex-col gap-2.5 px-3 pt-1 pb-3.5">{children}</div>
      </Accordion.Panel>
    </Accordion.Item>
  );
}

/**
 * 실시간 진행률 바 (SSE 수집 상태 표시)
 */
export function ProgressBar({ value = 0, max = 100, animated = false, className }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]',
        className
      )}
    >
      <div
        className={cn(
          'h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--signal)] transition-[width] duration-300 ease-out',
          animated && 'animate-pulse'
        )}
        style={{ width: `${Math.max(4, pct)}%` }}
      />
    </div>
  );
}
