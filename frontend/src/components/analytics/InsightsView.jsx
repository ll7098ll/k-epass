import React from 'react';
import { m } from 'motion/react';
import { MapPin, Globe2, GitBranch, Calendar, RotateCcw } from 'lucide-react';
import CompareStudio from './CompareStudio';
import { AppTooltip } from '../ui/Tooltip';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';

const INTEL_LENSES = [
  { id: 'regions', label: '전국 16시도 맵', short: '전국 맵', icon: MapPin },
  { id: 'global', label: '글로벌 아크', short: '글로벌', icon: Globe2 },
  { id: 'lifecycle', label: '정책 생애주기', short: '생애주기', icon: GitBranch },
  { id: 'calendar', label: '일정 · D-Day', short: '일정', icon: Calendar },
];

const PERIODS = [
  { label: 'ALL', value: null },
  { label: '7D', value: 7 },
  { label: '30D', value: 30 },
  { label: '90D', value: 90 },
];

/**
 * Page 3: 공간·비교 인텔리전스 스튜디오 (100vh 단일 렌즈 덱)
 * - 기존 2중 필터 바 + 끝없는 스크롤 카드 제거 → 상단 40px 4-아이콘 렌즈 스위치 + 100% 공간 무대
 */
export default function InsightsView({
  activeLens = 'regions',
  setActiveLens,
  calmMode = false,
  selectedDaysAgo,
  setSelectedDaysAgo,
  onResetFilters,
  onOpenPolicyById,
  onFilterFeedByRegionCategory,
}) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* 상단 1줄 통합 4-아이콘 렌즈 바 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-void)]/65 px-3 py-2">
        <div
          role="tablist"
          aria-label="공간 인텔리전스 렌즈"
          className="inline-flex items-center gap-0.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
        >
          {INTEL_LENSES.map((lens) => {
            const Icon = lens.icon;
            const active = activeLens === lens.id;
            return (
              <AppTooltip key={lens.id} content={lens.label} side="bottom">
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveLens && setActiveLens(lens.id)}
                  className={cn(
                    'relative inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-medium transition-colors whitespace-nowrap',
                    active
                      ? 'text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {active && (
                    <m.span
                      layoutId="intel-lens-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-[7px] border border-[var(--accent-border)] bg-[var(--accent-soft)]"
                    />
                  )}
                  <Icon size={13} className="relative z-10" />
                  <span className="relative z-10 hidden sm:inline">{lens.short}</span>
                </button>
              </AppTooltip>
            );
          })}
        </div>

        {/* 우측: 기간 세그먼트 + 초기화 아이콘 */}
        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="분석 기간"
            className="inline-flex items-center gap-0.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            {PERIODS.map((p) => {
              const active = selectedDaysAgo === p.value;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setSelectedDaysAgo && setSelectedDaysAgo(p.value)}
                  className={cn(
                    'h-6.5 rounded-[6px] px-2 font-mono text-[10.5px] font-semibold transition-colors',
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

          {selectedDaysAgo && onResetFilters && (
            <AppTooltip content="기간 초기화">
              <Button variant="ghost" size="iconXs" onClick={onResetFilters} aria-label="초기화">
                <RotateCcw size={12.5} />
              </Button>
            </AppTooltip>
          )}
        </div>
      </div>

      {/* 100% 공간 렌즈 무대 */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <CompareStudio
          mode={activeLens}
          selectedDaysAgo={selectedDaysAgo}
          calmMode={calmMode}
          onOpenPolicyById={onOpenPolicyById}
          onFilterFeedByRegionCategory={onFilterFeedByRegionCategory}
        />
      </div>
    </div>
  );
}
