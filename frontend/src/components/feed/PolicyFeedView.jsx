import React, { useState, useMemo } from 'react';
import {
  Download,
  Inbox,
  RotateCcw,
  Bookmark,
  Trash2,
  X,
  FileType2,
  MapPin,
  Calendar,
  ArrowUpDown,
  GraduationCap,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import PolicyCard from './PolicyCard';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect, SearchableSelect } from '../ui/Select';
import { PolicyCardSkeleton } from '../ui/Skeleton';
import {
  POLICY_CATEGORY_OPTIONS,
  DOC_TYPE_OPTIONS,
  DOC_TYPE_LABEL,
  POLICY_REGIONS,
  SCHOOL_LEVEL_OPTIONS,
  getCategoryLabel,
} from '../../constants/categories';
import { cn } from '../../lib/cn';

const PERIOD_OPTIONS = [
  { value: '', label: '전체 기간' },
  { value: '7', label: '최근 7일' },
  { value: '30', label: '최근 30일' },
  { value: '90', label: '최근 90일' },
  { value: '365', label: '최근 1년' },
];

const SORT_OPTIONS = [
  { value: 'latest', label: '최신순' },
  { value: 'relevance', label: '검색 관련도순' },
  { value: 'importance', label: '주요 정책 우선' },
  { value: 'oldest', label: '오래된순' },
];

export default function PolicyFeedView({
  documents,
  loadingDocs,
  loadingMoreDocs = false,
  hasMoreDocs = false,
  totalDocsCount = 0,
  fts5Used = false,
  onLoadMore,
  bookmarks,
  onlyBookmarked,
  setOnlyBookmarked,
  toggleBookmark,
  clearAllBookmarks,
  onOpenDetail,
  searchQuery,
  setSearchQuery,
  selectedCategory,
  setSelectedCategory,
  selectedDocType,
  setSelectedDocType,
  selectedRegion,
  setSelectedRegion,
  selectedSchoolLevel = '전체',
  setSelectedSchoolLevel,
  selectedImpactLevel = '전체',
  setSelectedImpactLevel,
  selectedDaysAgo,
  setSelectedDaysAgo,
  sortOrder,
  setSortOrder,
  docTypeCounts = {},
  categoryCounts = {},
  onResetFilters,
  onExportCSV,
}) {
  const [filterNow] = useState(() => Date.now());

  const visibleDocuments = useMemo(() => {
    if (!onlyBookmarked) return documents;

    let list = [...bookmarks];
    if (selectedCategory !== '전체') {
      list = list.filter((d) => d.category === selectedCategory);
    }
    if (selectedDocType !== '전체') {
      list = list.filter((d) => (d.doc_type || 'press') === selectedDocType);
    }
    if (selectedRegion !== '전체') {
      if (selectedRegion === '해외') {
        list = list.filter(
          (d) =>
            (d.region || '').startsWith('해외') || (d.region || '').startsWith('국제기구')
        );
      } else {
        list = list.filter((d) => (d.region || '').includes(selectedRegion));
      }
    }
    if (selectedSchoolLevel !== '전체') {
      list = list.filter((d) => d.school_level === selectedSchoolLevel);
    }
    if (selectedImpactLevel !== '전체') {
      list = list.filter((d) => (d.impact_level || 'MEDIUM') === selectedImpactLevel);
    }
    if (selectedDaysAgo) {
      const cutoff = filterNow - selectedDaysAgo * 86400 * 1000;
      list = list.filter((d) => d.published_at && new Date(d.published_at).getTime() >= cutoff);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((d) =>
        [d.title, d.translated_title, d.content, d.keywords, d.source_name]
          .filter(Boolean)
          .some((field) => field.toLowerCase().includes(q))
      );
    }

    if (sortOrder === 'oldest') {
      list.sort((a, b) => new Date(a.published_at || 0) - new Date(b.published_at || 0));
    } else if (sortOrder === 'importance') {
      const rank = { HIGH: 1, MEDIUM: 2, LOW: 3 };
      list.sort(
        (a, b) =>
          (rank[a.impact_level] || 2) - (rank[b.impact_level] || 2) ||
          new Date(b.published_at || 0) - new Date(a.published_at || 0)
      );
    } else {
      list.sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0));
    }

    return list;
  }, [
    onlyBookmarked,
    documents,
    bookmarks,
    selectedCategory,
    selectedDocType,
    selectedRegion,
    selectedSchoolLevel,
    selectedImpactLevel,
    selectedDaysAgo,
    searchQuery,
    sortOrder,
    filterNow,
  ]);

  const docTypeSelectOptions = useMemo(
    () =>
      DOC_TYPE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        count: opt.value !== '전체' ? docTypeCounts[opt.value] || 0 : undefined,
      })),
    [docTypeCounts]
  );

  const activeChips = useMemo(() => {
    const chips = [];
    if (searchQuery.trim()) {
      chips.push({
        id: 'search',
        label: `검색: "${searchQuery.trim()}"`,
        onRemove: () => setSearchQuery(''),
      });
    }
    if (selectedCategory !== '전체') {
      chips.push({
        id: 'category',
        label: `분야: ${getCategoryLabel(selectedCategory)}`,
        onRemove: () => setSelectedCategory('전체'),
      });
    }
    if (selectedDocType !== '전체') {
      chips.push({
        id: 'docType',
        label: `유형: ${DOC_TYPE_LABEL[selectedDocType] || selectedDocType}`,
        onRemove: () => setSelectedDocType('전체'),
      });
    }
    if (selectedRegion !== '전체') {
      const regLabel = POLICY_REGIONS.find((r) => r.value === selectedRegion)?.label || selectedRegion;
      chips.push({
        id: 'region',
        label: `지역: ${regLabel}`,
        onRemove: () => setSelectedRegion('전체'),
      });
    }
    if (selectedSchoolLevel !== '전체' && setSelectedSchoolLevel) {
      const lvlLabel =
        SCHOOL_LEVEL_OPTIONS.find((s) => s.value === selectedSchoolLevel)?.label || selectedSchoolLevel;
      chips.push({
        id: 'schoolLevel',
        label: `학교급: ${lvlLabel}`,
        onRemove: () => setSelectedSchoolLevel('전체'),
      });
    }
    if (selectedImpactLevel !== '전체' && setSelectedImpactLevel) {
      chips.push({
        id: 'impactLevel',
        label: selectedImpactLevel === 'HIGH' ? '주요 정책만 (HIGH)' : `영향도: ${selectedImpactLevel}`,
        onRemove: () => setSelectedImpactLevel('전체'),
      });
    }
    if (selectedDaysAgo) {
      chips.push({
        id: 'days',
        label: `최근 ${selectedDaysAgo}일`,
        onRemove: () => setSelectedDaysAgo(null),
      });
    }
    if (onlyBookmarked) {
      chips.push({
        id: 'bookmarked',
        label: '저장한 자료만',
        onRemove: () => setOnlyBookmarked(false),
      });
    }
    return chips;
  }, [
    searchQuery,
    selectedCategory,
    selectedDocType,
    selectedRegion,
    selectedSchoolLevel,
    selectedImpactLevel,
    selectedDaysAgo,
    onlyBookmarked,
    setSearchQuery,
    setSelectedCategory,
    setSelectedDocType,
    setSelectedRegion,
    setSelectedSchoolLevel,
    setSelectedImpactLevel,
    setSelectedDaysAgo,
    setOnlyBookmarked,
  ]);

  const hasActiveFilter = activeChips.length > 0;

  return (
    <div className="flex flex-col gap-4">
      {/* 1. 정교한 에디토리얼 필터 툴바 */}
      <section
        aria-label="정책 필터"
        className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:px-5 shadow-[var(--shadow-xs)] [box-shadow:var(--surface-highlight),var(--shadow-xs)] flex flex-col gap-3.5"
      >
        {/* 1-1. 분야 가로 스크롤 필 (양끝 그라데이션 페이드 마스크 + 컬러 도트) */}
        <div className="scroll-fade-x no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 py-0.5">
          {POLICY_CATEGORY_OPTIONS.map((cat) => {
            const cnt = cat.value === '전체' ? null : categoryCounts[cat.value];
            const isActive = selectedCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => setSelectedCategory(cat.value)}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-all whitespace-nowrap',
                  isActive
                    ? 'bg-[var(--accent)] text-white font-semibold shadow-[var(--shadow-xs)]'
                    : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                )}
              >
                {cat.value !== '전체' && (
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: isActive ? '#ffffff' : cat.colorVar }}
                    aria-hidden="true"
                  />
                )}
                <span>{cat.label}</span>
                {typeof cnt === 'number' && cnt > 0 && (
                  <span
                    className={cn(
                      'text-[11px] tabular-nums',
                      isActive ? 'text-white/80' : 'text-[var(--text-muted)]'
                    )}
                  >
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 1-2. 접근성 Base UI 필터 컨트롤 + 메타 액션 */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <AppSelect
              value={selectedDocType}
              onValueChange={setSelectedDocType}
              options={docTypeSelectOptions}
              ariaLabel="문서 유형"
              icon={FileType2}
            />

            <SearchableSelect
              value={selectedRegion}
              onValueChange={setSelectedRegion}
              options={POLICY_REGIONS}
              ariaLabel="지역 선택"
              searchPlaceholder="시도 · 해외 검색..."
              icon={MapPin}
            />

            {setSelectedSchoolLevel && (
              <AppSelect
                value={selectedSchoolLevel}
                onValueChange={setSelectedSchoolLevel}
                options={SCHOOL_LEVEL_OPTIONS}
                ariaLabel="학교급"
                icon={GraduationCap}
              />
            )}

            <AppSelect
              value={selectedDaysAgo ? String(selectedDaysAgo) : ''}
              onValueChange={(val) => setSelectedDaysAgo(val ? Number(val) : null)}
              options={PERIOD_OPTIONS}
              ariaLabel="기간"
              icon={Calendar}
            />

            <AppSelect
              value={sortOrder}
              onValueChange={setSortOrder}
              options={SORT_OPTIONS}
              ariaLabel="정렬 기준"
              icon={ArrowUpDown}
            />

            {setSelectedImpactLevel && (
              <Button
                variant={selectedImpactLevel === 'HIGH' ? 'active' : 'secondary'}
                size="sm"
                className="h-8.5"
                onClick={() =>
                  setSelectedImpactLevel((v) => (v === 'HIGH' ? '전체' : 'HIGH'))
                }
              >
                <Sparkles size={13} />
                <span>주요 정책만</span>
              </Button>
            )}

            <Button
              variant={onlyBookmarked ? 'active' : 'secondary'}
              size="sm"
              className="h-8.5"
              onClick={() => setOnlyBookmarked((v) => !v)}
            >
              <Bookmark size={13} fill={onlyBookmarked ? 'currentColor' : 'none'} />
              <span>저장한 자료</span>
              {bookmarks.length > 0 && (
                <span className="rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--text-primary)]">
                  {bookmarks.length}
                </span>
              )}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] text-[var(--text-muted)] tabular-nums px-1">
              {onlyBookmarked ? (
                <>
                  총 <strong className="font-bold text-[var(--text-primary)]">{visibleDocuments.length}</strong>건
                </>
              ) : (
                <>
                  총{' '}
                  <strong className="font-bold text-[var(--text-primary)]">
                    {(totalDocsCount || visibleDocuments.length).toLocaleString()}
                  </strong>
                  건
                  {totalDocsCount > visibleDocuments.length && (
                    <span className="ml-1 text-[11.5px]">({visibleDocuments.length}건 표시)</span>
                  )}
                </>
              )}
            </span>
            {!onlyBookmarked && fts5Used && searchQuery.trim() && (
              <Badge variant="accent" size="xs">
                FTS5 전문검색
              </Badge>
            )}

            {onlyBookmarked && bookmarks.length > 0 && (
              <Button variant="danger" size="sm" className="h-8.5" onClick={clearAllBookmarks}>
                <Trash2 size={12.5} />
                <span>전체 비우기</span>
              </Button>
            )}

            {hasActiveFilter && (
              <Button variant="ghost" size="sm" className="h-8.5" onClick={onResetFilters}>
                <RotateCcw size={12.5} />
                <span>초기화</span>
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              className="h-8.5"
              onClick={() =>
                onExportCSV(
                  visibleDocuments,
                  onlyBookmarked ? 'K-EPASS_저장자료' : 'K-EPASS_교육정책'
                )
              }
              title="현재 목록 CSV 저장"
            >
              <Download size={12.5} />
              <span>CSV</span>
            </Button>
          </div>
        </div>

        {/* 1-3. 활성 필터 칩 바 */}
        {hasActiveFilter && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            <span className="text-[11.5px] font-medium text-[var(--text-muted)] mr-1">적용 중</span>
            {activeChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] pl-2.5 pr-1.5 py-0.5 text-[11.5px] font-semibold text-[var(--accent)]"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`${chip.label} 제거`}
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-[var(--accent)]/15"
                >
                  <X size={10.5} />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* 2. 정책 카드 목록 / 스켈레톤 / 빈 상태 */}
      {!onlyBookmarked && loadingDocs ? (
        <PolicyCardSkeleton count={6} />
      ) : visibleDocuments.length === 0 ? (
        <div className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-16 text-center flex flex-col items-center gap-3 shadow-[var(--shadow-xs)]">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
            {onlyBookmarked ? <Bookmark size={22} /> : <Inbox size={22} />}
          </div>
          {onlyBookmarked ? (
            <>
              <p className="text-[15px] font-bold text-[var(--text-primary)]">
                {bookmarks.length === 0
                  ? '저장한 자료가 아직 없습니다'
                  : '현재 조건에 맞는 저장 자료가 없습니다'}
              </p>
              <p className="text-[13px] text-[var(--text-muted)] max-w-sm text-pretty-ko">
                {bookmarks.length === 0
                  ? '정책 카드 우측 상단의 북마크 아이콘을 눌러 주요 정책을 모아둘 수 있습니다.'
                  : '검색어나 적용된 필터 조건을 조정해 보세요.'}
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-1"
                onClick={() => (bookmarks.length === 0 ? setOnlyBookmarked(false) : onResetFilters())}
              >
                {bookmarks.length === 0 ? '전체 목록 보기' : '필터 초기화'}
              </Button>
            </>
          ) : (
            <>
              <p className="text-[15px] font-bold text-[var(--text-primary)]">
                조건에 맞는 정책 자료가 없습니다
              </p>
              <p className="text-[13px] text-[var(--text-muted)]">
                검색어나 분야·지역·기간 필터 조건을 변경해 보세요.
              </p>
              {hasActiveFilter && (
                <Button variant="secondary" size="sm" className="mt-1" onClick={onResetFilters}>
                  <RotateCcw size={12.5} />
                  <span>필터 초기화</span>
                </Button>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {visibleDocuments.map((doc) => (
            <PolicyCard
              key={doc.id}
              doc={doc}
              isBookmarked={bookmarks.some((b) => b.id === doc.id)}
              onToggleBookmark={toggleBookmark}
              onOpenDetail={onOpenDetail}
              onSearchKeyword={(kw) => setSearchQuery(kw)}
            />
          ))}

          {!onlyBookmarked && hasMoreDocs && onLoadMore && (
            <div className="mt-2 flex justify-center">
              <Button
                variant="secondary"
                size="md"
                onClick={onLoadMore}
                disabled={loadingMoreDocs}
                className="min-w-[220px]"
              >
                <ChevronDown size={15} />
                <span>
                  {loadingMoreDocs
                    ? '정책 자료를 더 불러오는 중...'
                    : `정책 더 보기 (${Math.max(0, totalDocsCount - visibleDocuments.length).toLocaleString()}건 남음)`}
                </span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
