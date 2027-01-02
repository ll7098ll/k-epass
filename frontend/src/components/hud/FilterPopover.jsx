import React, { useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { SlidersHorizontal, RotateCcw, MapPin, GraduationCap, ArrowUpDown, X } from 'lucide-react';
import { AppSelect, SearchableSelect } from '../ui/Select';
import {
  POLICY_CATEGORY_OPTIONS,
  DOC_TYPE_OPTIONS,
  POLICY_REGIONS,
  SCHOOL_LEVEL_OPTIONS,
} from '../../constants/categories';
import { getCategoryIcon, getDocTypeIcon } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

const PERIOD_CHIPS = [
  { value: null, label: '전체' },
  { value: 7, label: '7D' },
  { value: 30, label: '30D' },
  { value: 90, label: '90D' },
  { value: 365, label: '1Y' },
];

const SORT_OPTIONS = [
  { value: 'latest', label: '최신순' },
  { value: 'relevance', label: '관련도순' },
  { value: 'importance', label: '주요 정책 우선' },
  { value: 'oldest', label: '오래된순' },
];

/**
 * 22개+ 상시 노출 필터를 단일 아이콘 팝오버로 압축한 Tactical Filter Popover
 * - 12대 분야 아이콘 타일 그리드 + 5대 유형 아이콘 바 + 기간 + 지역/학교급/정렬
 */
export default function FilterPopover({
  selectedCategory = '전체',
  setSelectedCategory,
  selectedDocType = '전체',
  setSelectedDocType,
  selectedRegion = '전체',
  setSelectedRegion,
  selectedSchoolLevel = '전체',
  setSelectedSchoolLevel,
  selectedDaysAgo = null,
  setSelectedDaysAgo,
  sortOrder = 'latest',
  setSortOrder,
  keywordMode = 'policy',
  setKeywordMode,
  selectedFacet = 'all',
  setSelectedFacet,
  facets = [],
  categoryCounts = {},
  onResetFilters,
  showSort = false,
  align = 'start',
}) {
  const [open, setOpen] = useState(false);

  const activeCount = [
    selectedCategory !== '전체',
    selectedDocType !== '전체',
    selectedRegion !== '전체',
    selectedSchoolLevel !== '전체',
    Boolean(selectedDaysAgo),
    Boolean(setSelectedFacet && selectedFacet !== 'all'),
    showSort && sortOrder !== 'latest',
  ].filter(Boolean).length;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label="필터 열기"
        className={cn(
          'relative inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium transition-colors cursor-pointer',
          'border',
          activeCount > 0 || open
            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
            : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
        )}
      >
        <SlidersHorizontal size={13.5} />
        <span className="hidden sm:inline">필터</span>
        {activeCount > 0 && (
          <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-bold text-[var(--text-inverse)] tabular-nums">
            {activeCount}
          </span>
        )}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align={align} className="z-[1400]">
          <Popover.Popup
            className={cn(
              'ui-popup-scale w-[min(92vw,420px)] max-h-[82dvh] overflow-y-auto rounded-[14px] p-3.5',
              'hud-panel bg-[var(--bg-glass-strong)] border-[var(--border-strong)] shadow-[var(--shadow-lg)] outline-none flex flex-col gap-3.5'
            )}
          >
            {/* 헤더 */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
              <span className="hud-mono-label text-[var(--accent)]">FILTER MATRIX</span>
              <div className="flex items-center gap-1">
                {activeCount > 0 && onResetFilters && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[11px] font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw size={11} />
                    <span>초기화</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="필터 닫기"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* 1. 12대 분야 아이콘 그리드 */}
            {setSelectedCategory && (
              <div className="flex flex-col gap-1.5">
                <span className="hud-mono-label text-[var(--text-muted)]">DOMAIN</span>
                <div className="grid grid-cols-3 gap-1">
                  {POLICY_CATEGORY_OPTIONS.map((cat) => {
                    const Icon = getCategoryIcon(cat.value);
                    const active = selectedCategory === cat.value;
                    const cnt = cat.value === '전체' ? null : categoryCounts[cat.value];
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => setSelectedCategory(cat.value)}
                        className={cn(
                          'flex items-center justify-between gap-1 rounded-[8px] border px-2 py-1.5 text-left text-[11px] transition-colors',
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <Icon
                            size={12}
                            className="shrink-0"
                            style={{ color: active ? 'var(--accent)' : cat.colorVar }}
                          />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        {typeof cnt === 'number' && cnt > 0 && (
                          <span className="font-mono text-[9.5px] text-[var(--text-dim)] tabular-nums">
                            {cnt}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. 문서 유형 아이콘 바 */}
            {setSelectedDocType && (
              <div className="flex flex-col gap-1.5">
                <span className="hud-mono-label text-[var(--text-muted)]">SOURCE TYPE</span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                  {DOC_TYPE_OPTIONS.map((opt) => {
                    const Icon = getDocTypeIcon(opt.value);
                    const active = selectedDocType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSelectedDocType(opt.value)}
                        title={opt.label}
                        className={cn(
                          'flex flex-col items-center justify-center gap-1 rounded-[8px] border py-1.5 px-1 text-[10px] transition-colors',
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <Icon size={12.5} />
                        <span className="truncate max-w-full">{opt.value === '전체' ? '전체' : opt.label.replace('보도자료', '보도').replace('국책연구', '연구').replace('교육언론', '언론').replace('정책·입법', '입법').replace('해외·학술', '학술')}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. 기간 세그먼트 */}
            {setSelectedDaysAgo && (
              <div className="flex flex-col gap-1.5">
                <span className="hud-mono-label text-[var(--text-muted)]">TIME WINDOW</span>
                <div className="grid grid-cols-5 gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                  {PERIOD_CHIPS.map((p) => {
                    const active = selectedDaysAgo === p.value;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setSelectedDaysAgo(p.value)}
                        className={cn(
                          'h-7 rounded-[7px] font-mono text-[11px] font-semibold transition-colors',
                          active
                            ? 'bg-[var(--accent)] text-[var(--text-inverse)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. 지역 / 학교급 / 정렬 */}
            <div className="grid grid-cols-2 gap-2">
              {setSelectedRegion && (
                <div className="flex flex-col gap-1">
                  <span className="hud-mono-label text-[var(--text-muted)]">REGION</span>
                  <SearchableSelect
                    value={selectedRegion}
                    onValueChange={setSelectedRegion}
                    options={POLICY_REGIONS}
                    ariaLabel="지역 선택"
                    searchPlaceholder="시도 · 해외 검색..."
                    icon={MapPin}
                    className="w-full"
                  />
                </div>
              )}

              {setSelectedSchoolLevel && (
                <div className="flex flex-col gap-1">
                  <span className="hud-mono-label text-[var(--text-muted)]">LEVEL</span>
                  <AppSelect
                    value={selectedSchoolLevel}
                    onValueChange={setSelectedSchoolLevel}
                    options={SCHOOL_LEVEL_OPTIONS}
                    ariaLabel="학교급"
                    icon={GraduationCap}
                    fullWidth
                  />
                </div>
              )}
            </div>

            {/* 5. v3.5 정책 키워드 모드 & 5-패싯 온톨로지 */}
            {setKeywordMode && (
              <div className="flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                <span className="hud-mono-label text-[var(--text-muted)]">KEYWORD ENGINE</span>
                <div className="grid grid-cols-2 gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                  {[
                    { id: 'policy', label: '정책 핵심어' },
                    { id: 'broad', label: '확장 탐색' },
                  ].map((m) => {
                    const active = keywordMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setKeywordMode(m.id)}
                        className={cn(
                          'h-7 rounded-[7px] text-[11.5px] font-semibold transition-colors',
                          active
                            ? 'bg-[var(--accent)] text-[var(--text-inverse)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {setSelectedFacet && facets.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="hud-mono-label text-[var(--text-muted)]">POLICY FACETS</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedFacet('all')}
                    className={cn(
                      'rounded-[7px] border px-2 py-1 text-[11px] font-medium transition-colors',
                      selectedFacet === 'all'
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    전체
                  </button>
                  {facets.map((f) => {
                    const active = selectedFacet === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        title={f.desc}
                        onClick={() => setSelectedFacet(active ? 'all' : f.id)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-[7px] border px-2 py-1 text-[11px] font-medium transition-colors tabular-nums',
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <span>{f.label}</span>
                        <span className="font-mono text-[9.5px] opacity-70">{f.keyword_count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showSort && setSortOrder && (
              <div className="flex flex-col gap-1">
                <span className="hud-mono-label text-[var(--text-muted)]">SORT</span>
                <AppSelect
                  value={sortOrder}
                  onValueChange={setSortOrder}
                  options={SORT_OPTIONS}
                  ariaLabel="정렬 기준"
                  icon={ArrowUpDown}
                  fullWidth
                />
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
