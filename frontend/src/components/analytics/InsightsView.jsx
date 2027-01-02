import React, { useState, useMemo } from 'react';
import {
  ArrowRight,
  RotateCcw,
  X,
  ChevronDown,
  ChevronUp,
  Layers,
  Globe2,
  Sparkles,
  Hash,
  MapPin,
  FileType2,
  FolderKanban,
  Cloud,
  Network,
  Flame,
  GitBranch,
  Calendar,
  Search,
  RefreshCw,
} from 'lucide-react';
import KeywordWordCloud from './KeywordWordCloud';
import KeywordNetworkGraph from './KeywordNetworkGraph';
import CompareStudio from './CompareStudio';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect, SearchableSelect } from '../ui/Select';
import { InsightsSkeleton } from '../ui/Skeleton';
import {
  POLICY_CATEGORY_OPTIONS,
  DOC_TYPE_OPTIONS,
  POLICY_REGIONS,
  SCHOOL_LEVEL_OPTIONS,
  getCategoryLabel,
  getCategoryColorVar,
} from '../../constants/categories';
import { cn } from '../../lib/cn';

const TONE_COLORS = [
  'var(--tone-0)',
  'var(--tone-1)',
  'var(--tone-2)',
  'var(--tone-3)',
];

const PERIODS = [
  { label: '전체', value: null },
  { label: '7일', value: 7 },
  { label: '30일', value: 30 },
  { label: '90일', value: 90 },
];

export default function InsightsView({
  trends,
  theme = 'light',
  loading = false,
  searchQuery = '',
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
  minEdge = 1,
  setMinEdge,
  graphTopN = 90,
  setGraphTopN,
  includeGraphDocs = false,
  setIncludeGraphDocs,
  keywordMode = 'policy',
  setKeywordMode,
  selectedFacet = 'all',
  setSelectedFacet,
  onResetFilters,
  onOpenPolicyById,
  onFilterFeedByKeyword,
  onFilterFeedByCategory,
  onFilterFeedByRegion,
  onFilterFeedByRegionCategory,
  initialStudioTab = null,
  initialVizMode = null,
  initialPickedRegion = null,
}) {
  const [studioTab, setStudioTab] = useState(initialStudioTab || 'overview'); // 'overview' | 'regions' | 'global' | 'lifecycle' | 'calendar'
  const [vizMode, setVizMode] = useState(initialVizMode || 'wordcloud'); // 'wordcloud' | 'graph'
  const [selectedKeyword, setSelectedKeyword] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [hoveredBarIdx, setHoveredBarIdx] = useState(null);

  const [prevInitTab, setPrevInitTab] = useState(initialStudioTab);
  if (initialStudioTab && initialStudioTab !== prevInitTab) {
    setPrevInitTab(initialStudioTab);
    setStudioTab(initialStudioTab);
  }
  const [prevInitViz, setPrevInitViz] = useState(initialVizMode);
  if (initialVizMode && initialVizMode !== prevInitViz) {
    setPrevInitViz(initialVizMode);
    setVizMode(initialVizMode);
  }

  const scopeKey = `${searchQuery.trim()}|${selectedCategory}|${selectedDocType}|${selectedRegion}|${selectedSchoolLevel}|${selectedImpactLevel}|${selectedDaysAgo ?? ''}|${keywordMode}|${selectedFacet}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  if (scopeKey !== prevScopeKey) {
    setPrevScopeKey(scopeKey);
    setSelectedKeyword(null);
    setSelectedEdgeId(null);
  }

  const nodes = useMemo(() => trends?.network?.nodes || [], [trends]);
  const edges = useMemo(() => trends?.network?.edges || [], [trends]);
  const wordcloud = useMemo(() => trends?.wordcloud || [], [trends]);
  const facetDist = useMemo(() => trends?.facet_distribution || [], [trends]);

  const selectedNodeObj = useMemo(
    () => (selectedKeyword ? nodes.find((n) => n.id === selectedKeyword) || null : null),
    [selectedKeyword, nodes]
  );

  const selectedEdgeObj = useMemo(
    () => (selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) || null : null),
    [selectedEdgeId, edges]
  );

  const activeSelectedKeyword = selectedNodeObj ? selectedNodeObj.id : null;

  const topKeywords = useMemo(
    () => [...nodes].sort((a, b) => b.count - a.count).slice(0, 10),
    [nodes]
  );

  const maxTopKwCount = useMemo(
    () => Math.max(...topKeywords.map((n) => n.count || 1), 1),
    [topKeywords]
  );

  const categorySelectOptions = useMemo(
    () =>
      POLICY_CATEGORY_OPTIONS.map((c) => ({
        value: c.value,
        label: c.value === '전체' ? '모든 분야' : c.label,
      })),
    []
  );

  const handleSelectKeyword = (kw) => {
    setSelectedEdgeId(null);
    setSelectedKeyword((prev) => (prev === kw ? null : kw));
  };

  const handleSelectEdge = (edge) => {
    setSelectedKeyword(null);
    const nextId = edge?.id || null;
    setSelectedEdgeId((prev) => (prev && prev === nextId ? null : nextId));
  };

  const handleClearSelection = () => {
    setSelectedKeyword(null);
    setSelectedEdgeId(null);
  };

  const hasScopeFilter =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== '전체' ||
    selectedDocType !== '전체' ||
    selectedRegion !== '전체' ||
    selectedSchoolLevel !== '전체' ||
    selectedImpactLevel !== '전체' ||
    Boolean(selectedDaysAgo);

  const categories = trends?.category_distribution || [];
  const visibleCategories = showAllCategories ? categories : categories.slice(0, 6);
  const timeline = trends?.timeline || [];
  const maxTimelineCount = Math.max(...timeline.map((t) => t.count), 1);

  const totalDocs = trends?.total_docs ?? 0;
  const koreanCount = trends?.korean_count ?? 0;
  const globalCount = trends?.global_count ?? 0;
  const highImpactCount = trends?.high_impact_count ?? 0;
  const koreanPct = totalDocs > 0 ? Math.round((koreanCount / totalDocs) * 100) : 0;
  const highImpactPct = totalDocs > 0 ? Math.round((highImpactCount / totalDocs) * 100) : 0;

  const sidePanelContent = selectedEdgeObj ? (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11.5px] font-medium text-[var(--text-muted)] tabular-nums">
            함께 나온 문서 {selectedEdgeObj.weight}건
          </div>
          <h3 className="mt-0.5 text-[15px] font-bold text-[var(--text-primary)] leading-snug">
            {selectedEdgeObj.sourceId || selectedEdgeObj.source} — {selectedEdgeObj.targetId || selectedEdgeObj.target}
          </h3>
        </div>
        <Button
          variant="ghost"
          size="iconXs"
          onClick={() => setSelectedEdgeId(null)}
          aria-label="선택 해제"
        >
          <X size={15} />
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {(selectedEdgeObj.sample_docs || []).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
            className="w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
              <span className="truncate font-semibold text-[var(--text-secondary)]">{d.source_name}</span>
              <span className="shrink-0">{d.published_date}</span>
            </div>
            <div className="line-clamp-2 text-[12.5px] font-medium leading-snug text-[var(--text-primary)]">
              {d.title}
            </div>
          </button>
        ))}
      </div>
    </>
  ) : selectedNodeObj ? (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{
              backgroundColor: TONE_COLORS[(selectedNodeObj.cluster || 0) % TONE_COLORS.length],
            }}
          />
          <h3 className="truncate text-[15.5px] font-bold text-[var(--text-primary)]">
            {selectedNodeObj.label}
          </h3>
          <Badge variant="neutral" size="xs" className="tabular-nums">
            {selectedNodeObj.count}건
          </Badge>
          {selectedNodeObj.facet_label && (
            <Badge variant="outline" size="xs">
              {selectedNodeObj.facet_label}
            </Badge>
          )}
          {selectedNodeObj.is_bridge && (
            <Badge variant="accent" size="xs">
              교량 허브
            </Badge>
          )}
        </div>
        <Button
          variant="ghost"
          size="iconXs"
          onClick={() => setSelectedKeyword(null)}
          aria-label="선택 해제"
        >
          <X size={15} />
        </Button>
      </div>

      {selectedNodeObj.related && selectedNodeObj.related.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="text-[11.5px] font-bold text-[var(--text-muted)]">함께 쓰인 키워드</div>
          <div className="flex flex-wrap gap-1.5">
            {selectedNodeObj.related.map((r) => (
              <button
                key={r.keyword}
                type="button"
                onClick={() => setSelectedKeyword(r.keyword)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
              >
                <span>{r.keyword}</span>
                <span className="text-[10.5px] text-[var(--text-muted)] tabular-nums">{r.weight}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[11.5px] font-bold text-[var(--text-muted)]">
        <span>관련 정책 문서</span>
        <span>{getCategoryLabel(selectedNodeObj.category)}</span>
      </div>

      <div className="flex flex-col gap-2">
        {(selectedNodeObj.top_docs || []).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
            className="w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
          >
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
              <span className="truncate font-semibold text-[var(--text-secondary)]">{d.source_name}</span>
              <span className="shrink-0">{d.published_date}</span>
            </div>
            <div className="line-clamp-2 text-[12.5px] font-medium leading-snug text-[var(--text-primary)]">
              {d.title}
            </div>
          </button>
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-1.5">
        {setSearchQuery && searchQuery.trim() !== selectedNodeObj.label && (
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() => setSearchQuery(selectedNodeObj.label)}
          >
            <Search size={12.5} />
            <span>'{selectedNodeObj.label}' 기준 클라우드·연결망 보기</span>
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          className="w-full"
          onClick={() => onFilterFeedByKeyword && onFilterFeedByKeyword(selectedNodeObj.label)}
        >
          <span>목록에서 '{selectedNodeObj.label}' 보기</span>
          <ArrowRight size={13} />
        </Button>
      </div>
    </>
  ) : (
    <>
      <div className="flex items-center justify-between text-[11.5px] font-bold text-[var(--text-muted)]">
        <span>많이 나온 키워드 TOP 10</span>
        <span>문서 수</span>
      </div>
      <div className="flex flex-col gap-1">
        {topKeywords.map((node, idx) => {
          const barPct = Math.max(8, Math.round(((node.count || 1) / maxTopKwCount) * 100));
          const tone = TONE_COLORS[(node.cluster || 0) % TONE_COLORS.length];
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedKeyword(node.id)}
              className="group relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-[8px] px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 rounded-[8px] opacity-[0.07] transition-opacity group-hover:opacity-[0.14]"
                style={{ width: `${barPct}%`, backgroundColor: tone }}
              />
              <div className="relative z-10 flex items-center gap-2 min-w-0">
                <span className="w-4 text-[11px] font-bold text-[var(--text-muted)] tabular-nums">
                  {idx + 1}
                </span>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: tone }}
                />
                <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                  {node.label}
                </span>
              </div>
              <span className="relative z-10 shrink-0 text-[12px] font-semibold text-[var(--text-muted)] tabular-nums">
                {node.count}건
              </span>
            </button>
          );
        })}
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-4.5">
      {/* 0. 정책 인텔리전스 스튜디오 서브 탭 (키워드 · 16개 시도 비교 · 국내 vs 해외 · 생애주기 · 일정) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] pb-3">
        <div
          role="tablist"
          aria-label="동향 및 비교 분석 모드"
          className="inline-flex flex-wrap items-center gap-1 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
        >
          {[
            { id: 'overview', label: '키워드 · 연결망', icon: Network },
            { id: 'regions', label: '16개 시도 비교', icon: MapPin },
            { id: 'global', label: '국내 vs 해외', icon: Globe2 },
            { id: 'lifecycle', label: '정책 생애주기', icon: GitBranch },
            { id: 'calendar', label: '정책 일정', icon: Calendar },
          ].map((t) => {
            const Icon = t.icon;
            const active = studioTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStudioTab(t.id)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-medium transition-all whitespace-nowrap',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon size={13.5} className={active ? 'text-[var(--accent)]' : undefined} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. 분석 범위 필터 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="분석 기간"
            className="inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
          >
            {PERIODS.map((p) => {
              const active = selectedDaysAgo === p.value;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setSelectedDaysAgo(p.value)}
                  className={cn(
                    'h-7.5 rounded-[7px] px-2.5 text-[12px] font-medium transition-all',
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <AppSelect
            value={selectedCategory}
            onValueChange={setSelectedCategory}
            options={categorySelectOptions}
            ariaLabel="분야"
            icon={FolderKanban}
          />

          <AppSelect
            value={selectedDocType}
            onValueChange={setSelectedDocType}
            options={DOC_TYPE_OPTIONS}
            ariaLabel="문서 유형"
            icon={FileType2}
          />

          <SearchableSelect
            value={selectedRegion}
            onValueChange={setSelectedRegion}
            options={POLICY_REGIONS}
            ariaLabel="지역"
            searchPlaceholder="시도 · 해외 검색..."
            icon={MapPin}
          />

          {setSearchQuery && (
            <div
              className={cn(
                'inline-flex h-8.5 items-center gap-1.5 rounded-[9px] border bg-[var(--bg-surface)] px-2.5 shadow-[var(--shadow-xs)] transition-colors',
                searchQuery.trim()
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent-ring)]'
                  : 'border-[var(--border-default)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]'
              )}
            >
              <Search size={13} className="shrink-0 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearchQuery('');
                    e.currentTarget.blur();
                  } else if (e.key === 'Enter' && (e.nativeEvent?.isComposing || e.keyCode === 229)) {
                    return;
                  }
                }}
                placeholder="키워드별 분석 (예: 수능, AI)"
                aria-label="키워드별 워드클라우드·연결망 필터"
                className="w-[155px] sm:w-[175px] bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="키워드 필터 지우기"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}

          {selectedSchoolLevel !== '전체' && setSelectedSchoolLevel && (
            <button
              type="button"
              onClick={() => setSelectedSchoolLevel('전체')}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 text-[11.5px] font-semibold text-[var(--accent)]"
            >
              <span>
                학교급: {SCHOOL_LEVEL_OPTIONS.find((s) => s.value === selectedSchoolLevel)?.label || selectedSchoolLevel}
              </span>
              <X size={11} />
            </button>
          )}

          {selectedImpactLevel !== '전체' && setSelectedImpactLevel && (
            <button
              type="button"
              onClick={() => setSelectedImpactLevel('전체')}
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 text-[11.5px] font-semibold text-[var(--accent)]"
            >
              <span>{selectedImpactLevel === 'HIGH' ? '주요 정책만 (HIGH)' : `영향도: ${selectedImpactLevel}`}</span>
              <X size={11} />
            </button>
          )}

          {hasScopeFilter && (
            <Button variant="ghost" size="sm" className="h-8.5" onClick={onResetFilters}>
              <RotateCcw size={12.5} />
              <span>초기화</span>
            </Button>
          )}
        </div>

        {loading && trends && studioTab === 'overview' && (
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--accent)]">
            <RefreshCw size={12} className="animate-spin" />
            <span>분석 갱신 중...</span>
          </span>
        )}
      </div>

      {studioTab !== 'overview' ? (
        <CompareStudio
          mode={studioTab}
          selectedDaysAgo={selectedDaysAgo}
          initialPickedRegion={initialPickedRegion}
          onOpenPolicyById={onOpenPolicyById}
          onFilterFeedByRegionCategory={onFilterFeedByRegionCategory}
        />
      ) : loading && !trends ? (
        <InsightsSkeleton />
      ) : (
        <>
          {/* 2. 에디토리얼 헤드라인 + Bento KPI 4열 스트립 */}
          <section
            aria-label="수집 현황 요약"
            className="flex flex-col gap-3"
          >
            <div className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-4 shadow-[var(--shadow-xs)] [box-shadow:var(--surface-highlight),var(--shadow-xs)]">
              <div className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-[0.04em] text-[var(--accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />
                <span>POLICY PULSE BRIEF</span>
              </div>
              <h1 className="mt-1 text-[16.5px] sm:text-[18px] font-bold leading-[1.45] tracking-[-0.02em] text-[var(--text-primary)] text-balance-ko">
                {trends?.headline || '조건에 맞는 정책 자료가 없습니다.'}
              </h1>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {/* KPI 1: 전체 분석 자료 */}
              <div className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
                <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-muted)]">
                  <span>분석 대상 자료</span>
                  <Layers size={14} className="text-[var(--accent)]" />
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-[24px] font-extrabold tracking-[-0.03em] text-[var(--text-primary)] tabular-nums">
                    {totalDocs.toLocaleString()}
                  </span>
                  <span className="text-[12px] text-[var(--text-muted)]">건</span>
                </div>
                <div className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                  {categories.length}개 정책 분야 분포
                </div>
              </div>

              {/* KPI 2: 국내 · 해외 비중 */}
              <div className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
                <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-muted)]">
                  <span>국내 · 해외 비중</span>
                  <Globe2 size={14} className="text-[var(--signal)]" />
                </div>
                <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[22px] font-extrabold tracking-[-0.03em] text-[var(--text-primary)]">
                    {koreanCount}
                  </span>
                  <span className="text-[13px] text-[var(--text-muted)]">/ {globalCount}</span>
                </div>
                <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-300"
                    style={{ width: `${koreanPct}%` }}
                  />
                  <div
                    className="h-full bg-[var(--signal)] transition-[width] duration-300"
                    style={{ width: `${100 - koreanPct}%` }}
                  />
                </div>
              </div>

              {/* KPI 3: 주요 정책 */}
              <div className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
                <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-muted)]">
                  <span>주요 정책 (HIGH)</span>
                  <Sparkles size={14} className="text-[var(--status-alert)]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                  <span className="text-[24px] font-extrabold tracking-[-0.03em] text-[var(--status-alert)]">
                    {highImpactCount}
                  </span>
                  <Badge variant="alert" size="xs">
                    {highImpactPct}%
                  </Badge>
                </div>
                <div className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                  핵심 제도·예산·개편 의제
                </div>
              </div>

              {/* KPI 4: 추출 키워드 & 연결 */}
              <div className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
                <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-muted)]">
                  <span>핵심 키워드망</span>
                  <Hash size={14} className="text-[var(--tone-1)]" />
                </div>
                <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-[24px] font-extrabold tracking-[-0.03em] text-[var(--text-primary)]">
                    {nodes.length}
                  </span>
                  <span className="text-[12px] text-[var(--text-muted)]">
                    노드 · {(trends?.network?.edges || []).length} 연결
                  </span>
                </div>
                <div className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                  공동출현 네트워크 분석
                </div>
              </div>
            </div>

            {/* 핵심 정책 시그널 카드 스트립 (백엔드 trends.signals 활성화) */}
            {Array.isArray(trends?.signals) && trends.signals.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {trends.signals.slice(0, 4).map((sig) => {
                  const primaryKw = sig.related_keywords?.[0];
                  const firstDocId = sig.doc_ids?.[0];
                  const handleSignalClick = () => {
                    if (primaryKw && nodes.some((n) => n.id === primaryKw)) {
                      handleSelectKeyword(primaryKw);
                    } else if (firstDocId && onOpenPolicyById) {
                      onOpenPolicyById(firstDocId);
                    }
                  };
                  return (
                    <button
                      key={sig.id}
                      type="button"
                      onClick={handleSignalClick}
                      className="group flex flex-col gap-1.5 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 text-left shadow-[var(--shadow-xs)] transition-all hover:-translate-y-[1px] hover:border-[var(--accent-border)] hover:shadow-[var(--shadow-sm)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant={sig.type === 'impact' ? 'alert' : sig.type === 'hub' ? 'signal' : 'accent'}
                          size="xs"
                        >
                          {sig.badge}
                        </Badge>
                        {sig.metric && (
                          <span className="text-[11.5px] font-bold text-[var(--text-secondary)] tabular-nums">
                            {sig.metric}
                          </span>
                        )}
                      </div>
                      <div className="line-clamp-1 text-[13px] font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                        {sig.title}
                      </div>
                      <p className="line-clamp-2 text-[11.5px] leading-[1.55] text-[var(--text-muted)] text-pretty-ko">
                        {sig.summary}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
            {/* 급상승 의제 (Burst / Momentum) TOP 5 + SVG 스파크라인 */}
            {Array.isArray(trends?.burst_keywords) && trends.burst_keywords.length > 0 && (
              <div className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--text-primary)]">
                    <Flame size={14} className="text-[var(--status-alert)]" />
                    <span>급상승 정책 의제 (최근 7일 모멘텀)</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">클릭 시 키워드 상세 탐색</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {trends.burst_keywords.slice(0, 5).map((b) => {
                    const pts = Array.isArray(b.sparkline) && b.sparkline.length > 1 ? b.sparkline : [0, 1, 1, 2];
                    const maxP = Math.max(...pts, 1);
                    const poly = pts
                      .map((v, i) => `${(i / (pts.length - 1)) * 64},${20 - (v / maxP) * 16}`)
                      .join(' ');
                    return (
                      <button
                        key={b.keyword}
                        type="button"
                        onClick={() => handleSelectKeyword(b.keyword)}
                        className="flex flex-col gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-left transition-colors hover:border-[var(--accent-border)]"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[12.5px] font-bold text-[var(--text-primary)]">
                            #{b.keyword}
                          </span>
                          <Badge
                            variant={b.momentum === 'new' || b.momentum === 'emerging' ? 'alert' : 'neutral'}
                            size="xs"
                            className="tabular-nums shrink-0"
                          >
                            {b.momentum === 'new' ? 'NEW' : `${b.wow_pct > 0 ? '+' : ''}${Math.round(b.wow_pct)}%`}
                          </Badge>
                        </div>
                        <div className="flex items-end justify-between gap-2">
                          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            7일 {b.recent_7d}건 · 누적 {b.count}건
                          </span>
                          <svg width="66" height="22" viewBox="0 0 66 22" className="shrink-0 overflow-visible">
                            <polyline
                              fill="none"
                              stroke="var(--accent)"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={poly}
                            />
                          </svg>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 3. 키워드 클라우드 & 옵시디언 지식 연결망 스튜디오 */}
          <section
            aria-label="키워드 및 연관 주제 탐색"
            className="overflow-hidden rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
          >
            <div className="flex flex-col gap-2.5 border-b border-[var(--border-default)] px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                    {vizMode === 'wordcloud' ? '주요 정책 키워드 클라우드' : '연관 주제 지식 연결망'}
                  </h2>
                  <Badge variant="neutral" size="xs" className="tabular-nums">
                    {vizMode === 'wordcloud'
                      ? wordcloud.length > 42
                        ? `상위 42 / ${wordcloud.length}개`
                        : `${wordcloud.length}개`
                      : `${nodes.length} 노드`}
                  </Badge>
                  {searchQuery.trim() && (
                    <Badge variant="accent" size="xs">
                      #{searchQuery.trim()}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {setKeywordMode && (
                    <div
                      role="group"
                      aria-label="키워드 추출 범위"
                      className="inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
                    >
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
                              'h-7 rounded-[7px] px-2.5 text-[11.5px] font-medium transition-all',
                              active
                                ? 'bg-[var(--bg-surface)] text-[var(--accent)] font-semibold shadow-[var(--shadow-xs)]'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            )}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div
                    role="tablist"
                    aria-label="시각화 보기 전환"
                    className="inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
                  >
                    {[
                      { id: 'wordcloud', label: '키워드', icon: Cloud },
                      { id: 'graph', label: '연관 주제', icon: Network },
                    ].map((tab) => {
                      const Icon = tab.icon;
                      const active = vizMode === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setVizMode(tab.id)}
                          className={cn(
                            'relative inline-flex h-7.5 items-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-medium transition-all duration-150',
                            active
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          )}
                        >
                          <Icon size={13} className={cn('relative z-10', active && 'text-[var(--accent)]')} />
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {setSelectedFacet && facetDist.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="정책 키워드 패싯 필터">
                  <button
                    type="button"
                    onClick={() => setSelectedFacet('all')}
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                      selectedFacet === 'all'
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    )}
                  >
                    <span>전체 정책어</span>
                  </button>
                  {facetDist.map((f) => {
                    const active = selectedFacet === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFacet(active ? 'all' : f.id)}
                        title={f.desc}
                        className={cn(
                          'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors tabular-nums',
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        )}
                      >
                        <span>{f.label}</span>
                        <span className="text-[10.5px] opacity-75">{f.keyword_count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              className={cn(
                'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_308px] items-stretch transition-opacity duration-150',
                loading && trends && 'opacity-70'
              )}
            >
              <div className="min-w-0">
                {vizMode === 'wordcloud' ? (
                  <KeywordWordCloud
                    words={wordcloud}
                    selectedKeyword={activeSelectedKeyword}
                    onSelectKeyword={handleSelectKeyword}
                  />
                ) : (
                  <KeywordNetworkGraph
                    network={trends?.network}
                    theme={theme}
                    selectedKeyword={activeSelectedKeyword}
                    selectedEdge={selectedEdgeObj}
                    minEdge={minEdge}
                    onChangeMinEdge={setMinEdge}
                    topN={graphTopN}
                    onChangeTopN={setGraphTopN}
                    includeDocs={includeGraphDocs}
                    onToggleIncludeDocs={setIncludeGraphDocs}
                    onSelectKeyword={handleSelectKeyword}
                    onSelectEdge={handleSelectEdge}
                    onClearSelection={handleClearSelection}
                    onOpenPolicyById={onOpenPolicyById}
                    fullscreenInspector={sidePanelContent}
                  />
                )}
              </div>

              {/* 우측 인스펙터 패널 */}
              <aside
                aria-label="선택 주제 상세"
                className="flex flex-col gap-3.5 border-t lg:border-t-0 lg:border-l border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 lg:max-h-[540px] overflow-y-auto"
              >
                {sidePanelContent}
              </aside>
            </div>
          </section>

          {/* 4. 하단 보조 현황 2열 */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-start">
            {/* 좌측: 분야별 OKLCH 컬러 막대 + 인터랙티브 최근 수집 추이 */}
            <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  분야별 정책 분포
                </h3>
                {categories.length > 6 && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setShowAllCategories((v) => !v)}
                  >
                    <span>{showAllCategories ? '접기' : '전체 보기'}</span>
                    {showAllCategories ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </Button>
                )}
              </div>

              <div className="flex flex-col gap-2">
                {visibleCategories.map((item) => {
                  const catColor = getCategoryColorVar(item.name);
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => onFilterFeedByCategory && onFilterFeedByCategory(item.name)}
                      className="group -mx-2 flex flex-col gap-1.5 rounded-[9px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: catColor }}
                          />
                          {getCategoryLabel(item.name)}
                        </span>
                        <span className="text-[12px] text-[var(--text-muted)] tabular-nums">
                          <strong className="font-semibold text-[var(--text-primary)]">
                            {item.count}건
                          </strong>{' '}
                          · {item.share}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${Math.max(4, item.share)}%`,
                            backgroundColor: catColor,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 인터랙티브 수집 추이 차트 */}
              {timeline.length > 1 && (
                <div className="border-t border-[var(--border-subtle)] pt-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[12.5px] font-bold text-[var(--text-secondary)]">
                      최근 수집 추이
                    </span>
                    <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                      {hoveredBarIdx !== null && timeline[hoveredBarIdx]
                        ? `${timeline[hoveredBarIdx].date} · ${timeline[hoveredBarIdx].count}건`
                        : `최근 ${timeline.length}일`}
                    </span>
                  </div>

                  <div
                    className="flex h-20 items-end gap-1 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 pt-3 pb-2"
                    onMouseLeave={() => setHoveredBarIdx(null)}
                  >
                    {timeline.map((pt, i) => {
                      const heightPct = Math.max(10, Math.round((pt.count / maxTimelineCount) * 100));
                      const isHovered = hoveredBarIdx === i;
                      const isLatest = i === timeline.length - 1;
                      return (
                        <button
                          key={pt.date}
                          type="button"
                          onMouseEnter={() => setHoveredBarIdx(i)}
                          onFocus={() => setHoveredBarIdx(i)}
                          aria-label={`${pt.date}: ${pt.count}건`}
                          className="group relative flex h-full flex-1 flex-col items-center justify-end"
                        >
                          <span
                            className={cn(
                              'w-full max-w-[22px] rounded-t-[4px] transition-all duration-150',
                              isHovered
                                ? 'bg-[var(--signal)] scale-y-105'
                                : isLatest
                                  ? 'bg-[var(--accent)]'
                                  : 'bg-[var(--accent)]/35 group-hover:bg-[var(--accent)]/75'
                            )}
                            style={{ height: `${heightPct}%` }}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[var(--text-muted)] tabular-nums">
                    <span>{timeline[0]?.date.slice(5)}</span>
                    <span>{timeline[timeline.length - 1]?.date.slice(5)}</span>
                  </div>
                </div>
              )}
          </section>

            {/* 우측: 주요 정책 + 지역별 현황 */}
            <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={14} className="text-[var(--status-alert)]" />
                  <h3 className="text-[14.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                    주요 정책 하이라이트
                  </h3>
                </div>
                <Badge variant="alert" size="xs" className="tabular-nums">
                  {(trends?.high_impact_docs || []).length}건
                </Badge>
              </div>

              {trends?.high_impact_docs && trends.high_impact_docs.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {trends.high_impact_docs.slice(0, 5).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                      className="group w-full rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
                        <span className="font-semibold text-[var(--accent)]">{d.source_name}</span>
                        <span className="text-[var(--text-muted)]">{d.published_date}</span>
                      </div>
                      <div className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                        {d.title}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-[var(--text-muted)] py-4 text-center">
                  현재 조건에 주요 정책으로 분류된 자료가 없습니다.
                </p>
              )}

              {trends?.regional_top && trends.regional_top.length > 0 && (
                <div className="border-t border-[var(--border-subtle)] pt-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[12.5px] font-bold text-[var(--text-secondary)]">
                      지역별 발행 현황
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">클릭 시 필터 이동</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {trends.regional_top.slice(0, 10).map((r) => (
                      <button
                        key={r.region}
                        type="button"
                        onClick={() => onFilterFeedByRegion && onFilterFeedByRegion(r.region)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                      >
                        <span>{r.region}</span>
                        <span className="text-[11px] font-bold text-[var(--text-muted)] tabular-nums">
                          {r.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </section>
          </div>
        </>
      )}
    </div>
  );
}
