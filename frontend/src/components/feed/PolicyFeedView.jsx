import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Inbox,
  RotateCcw,
  Bookmark,
  Trash2,
  X,
  Sparkles,
  ChevronDown,
} from 'lucide-react';
import PolicyCard from './PolicyCard';
import PolicyPreviewPane from './PolicyPreviewPane';
import FilterPopover from '../hud/FilterPopover';
import OdometerNumber from '../hud/OdometerNumber';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import { PolicyCardSkeleton } from '../ui/Skeleton';
import {
  DOC_TYPE_LABEL,
  POLICY_REGIONS,
  SCHOOL_LEVEL_OPTIONS,
  getCategoryLabel,
} from '../../constants/categories';

/**
 * Page 2: 실시간 정책 피드 — 마스터-디테일 100vh 관제 스트림 (Option A Tactical HUD)
 * - 상단 버튼 22개+ → 단일 커맨드 스트립 4개 아이콘(FilterPopover · HIGH · 저장함 · CSV)
 * - 좌측 58% 초압축 텔레메트리 행 + 우측 42% 즉시 도시에 프리뷰 (↑↓ 키보드 탐색 지원)
 */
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
  categoryCounts = {},
  onResetFilters,
  onExportCSV,
  isMobile = false,
}) {
  const [filterNow] = useState(() => Date.now());
  const [selectedId, setSelectedId] = useState(null);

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

  const activeDoc = useMemo(() => {
    if (!visibleDocuments.length) return null;
    const found = visibleDocuments.find((d) => d.id === selectedId);
    return found || visibleDocuments[0];
  }, [visibleDocuments, selectedId]);

  // 데스크톱 ↑ / ↓ / Enter 키보드 고속 탐색
  useEffect(() => {
    if (isMobile || !visibleDocuments.length) return undefined;
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const curIdx = visibleDocuments.findIndex((d) => d.id === activeDoc?.id);
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const next = visibleDocuments[Math.min(visibleDocuments.length - 1, curIdx + 1)];
        if (next) setSelectedId(next.id);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const prev = visibleDocuments[Math.max(0, curIdx - 1)];
        if (prev) setSelectedId(prev.id);
      } else if (e.key === 'Enter' && activeDoc) {
        if (document.activeElement === document.body) {
          e.preventDefault();
          if (onOpenDetail) onOpenDetail(activeDoc);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobile, visibleDocuments, activeDoc, onOpenDetail]);

  const activeChips = useMemo(() => {
    const chips = [];
    if (searchQuery.trim()) {
      chips.push({ id: 'search', label: `"${searchQuery.trim()}"`, onRemove: () => setSearchQuery('') });
    }
    if (selectedCategory !== '전체') {
      chips.push({
        id: 'category',
        label: getCategoryLabel(selectedCategory),
        onRemove: () => setSelectedCategory('전체'),
      });
    }
    if (selectedDocType !== '전체') {
      chips.push({
        id: 'docType',
        label: DOC_TYPE_LABEL[selectedDocType] || selectedDocType,
        onRemove: () => setSelectedDocType('전체'),
      });
    }
    if (selectedRegion !== '전체') {
      const regLabel = POLICY_REGIONS.find((r) => r.value === selectedRegion)?.label || selectedRegion;
      chips.push({ id: 'region', label: regLabel, onRemove: () => setSelectedRegion('전체') });
    }
    if (selectedSchoolLevel !== '전체' && setSelectedSchoolLevel) {
      const lvl = SCHOOL_LEVEL_OPTIONS.find((s) => s.value === selectedSchoolLevel)?.label || selectedSchoolLevel;
      chips.push({ id: 'schoolLevel', label: lvl, onRemove: () => setSelectedSchoolLevel('전체') });
    }
    if (selectedImpactLevel !== '전체' && setSelectedImpactLevel) {
      chips.push({ id: 'impact', label: 'HIGH', onRemove: () => setSelectedImpactLevel('전체') });
    }
    if (selectedDaysAgo) {
      chips.push({ id: 'days', label: `${selectedDaysAgo}D`, onRemove: () => setSelectedDaysAgo(null) });
    }
    if (onlyBookmarked) {
      chips.push({ id: 'saved', label: '저장함', onRemove: () => setOnlyBookmarked(false) });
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
  const displayTotal = onlyBookmarked ? visibleDocuments.length : totalDocsCount || visibleDocuments.length;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* 1. 울트라 슬림 커맨드 스트립 (버튼 4개) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-void)]/65 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <FilterPopover
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            selectedDocType={selectedDocType}
            setSelectedDocType={setSelectedDocType}
            selectedRegion={selectedRegion}
            setSelectedRegion={setSelectedRegion}
            selectedSchoolLevel={selectedSchoolLevel}
            setSelectedSchoolLevel={setSelectedSchoolLevel}
            selectedDaysAgo={selectedDaysAgo}
            setSelectedDaysAgo={setSelectedDaysAgo}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            categoryCounts={categoryCounts}
            onResetFilters={onResetFilters}
            showSort
          />

          {setSelectedImpactLevel && (
            <AppTooltip content="주요 정책(HIGH)만 보기">
              <Button
                variant={selectedImpactLevel === 'HIGH' ? 'active' : 'secondary'}
                size="sm"
                className="h-8 px-2.5"
                onClick={() =>
                  setSelectedImpactLevel((v) => (v === 'HIGH' ? '전체' : 'HIGH'))
                }
              >
                <Sparkles size={13} className="text-[var(--status-alert)]" />
                <span className="font-mono text-[11px]">HIGH</span>
              </Button>
            </AppTooltip>
          )}

          <AppTooltip content="저장한 자료만 보기">
            <Button
              variant={onlyBookmarked ? 'active' : 'secondary'}
              size="sm"
              className="h-8 px-2.5"
              onClick={() => setOnlyBookmarked((v) => !v)}
            >
              <Bookmark size={13} fill={onlyBookmarked ? 'currentColor' : 'none'} />
              {bookmarks.length > 0 && (
                <span className="font-mono text-[11px] font-bold tabular-nums">
                  {bookmarks.length}
                </span>
              )}
            </Button>
          </AppTooltip>

          {/* 활성 필터 초압축 칩 */}
          {activeChips.map((chip) => (
            <span
              key={chip.id}
              className="inline-flex h-6.5 items-center gap-1 rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] pl-2 pr-1 text-[11px] font-semibold text-[var(--accent)]"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`${chip.label} 해제`}
                className="inline-flex h-4 w-4 items-center justify-center rounded hover:bg-[var(--accent)]/20"
              >
                <X size={10} />
              </button>
            </span>
          ))}

          {hasActiveFilter && (
            <AppTooltip content="모든 필터 초기화">
              <Button variant="ghost" size="iconXs" onClick={onResetFilters} aria-label="필터 초기화">
                <RotateCcw size={12.5} />
              </Button>
            </AppTooltip>
          )}
        </div>

        {/* 우측 텔레메트리 카운트 & CSV 아이콘 */}
        <div className="flex items-center gap-1.5">
          {!onlyBookmarked && fts5Used && searchQuery.trim() && (
            <Badge variant="accent" size="xs" className="font-mono">
              FTS5
            </Badge>
          )}
          <span className="font-mono text-[11.5px] text-[var(--text-muted)] px-1">
            <OdometerNumber value={displayTotal} className="font-bold text-[var(--text-primary)]" />
            <span className="ml-0.5 text-[10px]">DOCS</span>
          </span>

          {onlyBookmarked && bookmarks.length > 0 && (
            <AppTooltip content="저장한 자료 전체 비우기">
              <Button variant="danger" size="iconSm" onClick={clearAllBookmarks} aria-label="전체 비우기">
                <Trash2 size={13} />
              </Button>
            </AppTooltip>
          )}

          <AppTooltip content="현재 목록 CSV 내보내기">
            <Button
              variant="secondary"
              size="iconSm"
              onClick={() =>
                onExportCSV(
                  visibleDocuments,
                  onlyBookmarked ? 'K-EPASS_저장자료' : 'K-EPASS_교육정책'
                )
              }
              aria-label="CSV 내보내기"
            >
              <Download size={13.5} />
            </Button>
          </AppTooltip>
        </div>
      </div>

      {/* 2. 마스터-디테일 2분할 본체 */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* 좌측 스트림 리스트 */}
        <div
          role="listbox"
          aria-label="정책 피드 목록"
          className="flex-1 min-w-0 overflow-y-auto px-3 py-2.5 pb-20 md:pb-4 flex flex-col gap-1.5"
        >
          {!onlyBookmarked && loadingDocs ? (
            <PolicyCardSkeleton count={8} />
          ) : visibleDocuments.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 py-16 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
                {onlyBookmarked ? <Bookmark size={20} /> : <Inbox size={20} />}
              </div>
              <p className="text-[14px] font-bold text-[var(--text-primary)]">
                {onlyBookmarked ? '저장한 자료가 없습니다' : '조건에 맞는 정책 자료가 없습니다'}
              </p>
              {hasActiveFilter && (
                <Button variant="secondary" size="xs" onClick={onResetFilters}>
                  <RotateCcw size={12} />
                  <span>필터 초기화</span>
                </Button>
              )}
            </div>
          ) : (
            <>
              {visibleDocuments.map((doc) => (
                <PolicyCard
                  key={doc.id}
                  doc={doc}
                  isSelected={!isMobile && activeDoc?.id === doc.id}
                  isBookmarked={bookmarks.some((b) => b.id === doc.id)}
                  onSelect={(d) => {
                    if (isMobile) {
                      if (onOpenDetail) onOpenDetail(d);
                    } else {
                      setSelectedId(d.id);
                    }
                  }}
                  onOpenDetail={onOpenDetail}
                  onToggleBookmark={toggleBookmark}
                />
              ))}

              {!onlyBookmarked && hasMoreDocs && onLoadMore && (
                <div className="pt-2 pb-4 flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onLoadMore}
                    disabled={loadingMoreDocs}
                    className="min-w-[200px]"
                  >
                    <ChevronDown size={14} />
                    <span className="font-mono text-[11.5px]">
                      {loadingMoreDocs
                        ? 'LOADING...'
                        : `LOAD MORE (+${Math.max(0, totalDocsCount - visibleDocuments.length).toLocaleString()})`}
                    </span>
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* 우측 인라인 도시에 프리뷰 (데스크톱 lg 이상) */}
        <aside
          aria-label="선택 정책 프리뷰"
          className="hidden lg:flex w-[400px] xl:w-[450px] shrink-0 flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)]/80"
        >
          <PolicyPreviewPane
            doc={activeDoc}
            isBookmarked={activeDoc ? bookmarks.some((b) => b.id === activeDoc.id) : false}
            onToggleBookmark={toggleBookmark}
            onOpenFullDetail={onOpenDetail}
            onSearchKeyword={(kw) => setSearchQuery(kw)}
          />
        </aside>
      </div>
    </div>
  );
}
