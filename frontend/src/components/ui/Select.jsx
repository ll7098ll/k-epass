import React, { useState, useMemo } from 'react';
import { Select } from '@base-ui/react/select';
import { Popover } from '@base-ui/react/popover';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * Base UI 접근성 Select 컴포넌트 (원시 <select> 전면 대체)
 */
export function AppSelect({
  value,
  onValueChange,
  options = [],
  placeholder = '선택',
  ariaLabel,
  id,
  icon: Icon,
  className,
  fullWidth = false,
}) {
  const normalizedValue = value === null || value === undefined ? '' : String(value);
  const selectedOpt = options.find((opt) => String(opt.value) === normalizedValue);

  return (
    <Select.Root
      value={normalizedValue}
      onValueChange={(nextVal) => {
        if (onValueChange) onValueChange(nextVal);
      }}
    >
      <Select.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-8.5 items-center justify-between gap-2 rounded-[9px] px-2.5 text-[12.5px] font-medium',
          'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)]',
          'shadow-[var(--shadow-xs)] transition-colors duration-150 cursor-pointer',
          'hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
          'data-[popup-open]:border-[var(--accent)] data-[popup-open]:ring-2 data-[popup-open]:ring-[var(--accent-ring)]',
          fullWidth ? 'w-full' : 'min-w-[104px]',
          className
        )}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          {Icon && <Icon size={13} className="shrink-0 text-[var(--text-muted)]" />}
          <span className="truncate">{selectedOpt ? selectedOpt.label : placeholder}</span>
        </span>
        <Select.Icon className="shrink-0 text-[var(--text-muted)] transition-transform duration-150 data-[popup-open]:rotate-180">
          <ChevronDown size={13} />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Positioner sideOffset={6} align="start" className="z-[1500]">
          <Select.Popup
            className={cn(
              'ui-popup-scale min-w-[var(--anchor-width)] max-h-72 overflow-y-auto rounded-[12px] p-1',
              'bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-md)]',
              'outline-none'
            )}
          >
            <Select.List className="flex flex-col gap-0.5">
              {options.map((opt) => {
                const strVal = String(opt.value);
                return (
                  <Select.Item
                    key={strVal}
                    value={strVal}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium',
                      'text-[var(--text-secondary)] cursor-pointer select-none outline-none transition-colors',
                      'data-[highlighted]:bg-[var(--bg-hover)] data-[highlighted]:text-[var(--text-primary)]',
                      'data-[selected]:bg-[var(--accent-soft)] data-[selected]:text-[var(--accent)] data-[selected]:font-semibold'
                    )}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Select.ItemText>{opt.label}</Select.ItemText>
                      {typeof opt.count === 'number' && opt.count > 0 && (
                        <span className="text-[11px] opacity-65 tabular-nums">{opt.count}</span>
                      )}
                    </span>
                    <Select.ItemIndicator className="shrink-0 text-[var(--accent)]">
                      <Check size={13} strokeWidth={2.4} />
                    </Select.ItemIndicator>
                  </Select.Item>
                );
              })}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

/**
 * 검색 가능한 Combobox Popover (19개 시도·해외 지역 선택 최적화)
 */
export function SearchableSelect({
  value,
  onValueChange,
  options = [],
  placeholder = '전체',
  searchPlaceholder = '지역 검색...',
  ariaLabel,
  icon: Icon,
  className,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedOpt = options.find((opt) => opt.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <Popover.Trigger
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-8.5 items-center justify-between gap-2 rounded-[9px] px-2.5 text-[12.5px] font-medium',
          'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)]',
          'shadow-[var(--shadow-xs)] transition-colors duration-150 cursor-pointer min-w-[116px]',
          'hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]',
          'data-[popup-open]:border-[var(--accent)] data-[popup-open]:ring-2 data-[popup-open]:ring-[var(--accent-ring)]',
          value && value !== '전체' && 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold',
          className
        )}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          {Icon && <Icon size={13} className="shrink-0 opacity-75" />}
          <span className="truncate">{selectedOpt ? selectedOpt.label : placeholder}</span>
        </span>
        <ChevronDown
          size={13}
          className={cn('shrink-0 opacity-65 transition-transform duration-150', open && 'rotate-180')}
        />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="start" className="z-[1500]">
          <Popover.Popup
            className={cn(
              'ui-popup-scale w-56 rounded-[12px] p-1.5',
              'bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-md)] outline-none'
            )}
          >
            <div className="flex items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5 h-8 mb-1.5">
              <Search size={12.5} className="text-[var(--text-muted)] shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full min-w-0 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="검색어 지우기"
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <div className="max-h-60 overflow-y-auto flex flex-col gap-0.5">
              {filtered.length === 0 ? (
                <div className="py-4 text-center text-[12px] text-[var(--text-muted)]">
                  일치하는 항목이 없습니다
                </div>
              ) : (
                filtered.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onValueChange(opt.value);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-colors',
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check size={13} strokeWidth={2.4} className="shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
