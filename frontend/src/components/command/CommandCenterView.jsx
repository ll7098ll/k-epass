import React, { useMemo, useState, useEffect } from 'react';
import { m } from 'motion/react';
import {
  Network,
  Map as MapIcon,
  Cloud,
  Sparkles,
  Flame,
  Layers,
  Globe2,
  ArrowRight,
  X,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Radio,
} from 'lucide-react';
import KeywordNetworkGraph from '../analytics/KeywordNetworkGraph';
import KeywordWordCloud from '../analytics/KeywordWordCloud';
import KoreaTacticalMap from '../analytics/KoreaTacticalMap';
import ArcGauge from '../hud/ArcGauge';
import FilterPopover from '../hud/FilterPopover';
import { useAutoDirector } from './useAutoDirector';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { AppTooltip } from '../ui/Tooltip';
import { getCategoryLabel } from '../../constants/categories';
import { shortenSourceName } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

const TONE_COLORS = ['var(--tone-0)', 'var(--tone-1)', 'var(--tone-2)', 'var(--tone-3)'];

const STAGE_MODES = [
  { id: 'graph', label: '지식 연결망', icon: Network },
  { id: 'map', label: '전국 전술 맵', icon: MapIcon },
  { id: 'cloud', label: '키워드 성운', icon: Cloud },
];

/**
 * Page 1: 메인 상황실 관제 허브 (Option A Tactical Minimal HUD)
 * - 100% 풀블리드 중앙 홀로그래픽 무대 (60fps 연결망 ↔ 대한민국 전술 지도 ↔ 키워드 성운)
 * - 좌하단 원형 아크 게이지 3개 + 급상승 스파크라인 칩
 * - 우측 컨텍스트 인스펙터 (유휴 시 Auto-Director 자동 순환 ↔ 클릭 시 즉시 타겟 락온)
 */
export default function CommandCenterView({
  trends,
  stats,
  theme = 'dark',
  calmMode = false,
  loading = false,
  selectedCategory,
  setSelectedCategory,
  selectedDocType,
  setSelectedDocType,
  selectedRegion,
  setSelectedRegion,
  selectedSchoolLevel,
  setSelectedSchoolLevel,
  selectedImpactLevel,
  setSelectedImpactLevel,
  selectedDaysAgo,
  setSelectedDaysAgo,
  minEdge,
  setMinEdge,
  graphTopN,
  setGraphTopN,
  includeGraphDocs,
  setIncludeGraphDocs,
  keywordMode = 'policy',
  setKeywordMode,
  selectedFacet = 'all',
  setSelectedFacet,
  onResetFilters,
  onOpenPolicyById,
  onFilterFeedByKeyword,
  onFilterFeedByRegion,
  onAutoDirectorChange,
}) {
  const [stageMode, setStageMode] = useState('graph'); // 'graph' | 'map' | 'cloud'
  const [selectedKeyword, setSelectedKeyword] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorHovered, setInspectorHovered] = useState(false);

  const nodes = useMemo(() => trends?.network?.nodes || [], [trends]);
  const edges = useMemo(() => trends?.network?.edges || [], [trends]);
  const wordcloud = useMemo(() => trends?.wordcloud || [], [trends]);
  const facetDist = useMemo(() => trends?.facet_distribution || [], [trends]);
  const burstKeywords = useMemo(() => (trends?.burst_keywords || []).slice(0, 5), [trends]);

  // Auto-Director 순환 대상: 급상승 키워드 우선, 없으면 상위 허브 키워드
  const directorQueue = useMemo(() => {
    const nodeIds = new Set(nodes.map((n) => n.id));
    const fromBurst = burstKeywords
      .filter((b) => nodeIds.has(b.keyword))
      .map((b) => ({
        keyword: b.keyword,
        tag: b.momentum === 'new' ? 'NEW' : `+${Math.round(b.wow_pct || 0)}%`,
        recent7d: b.recent_7d,
        sparkline: b.sparkline,
      }));
    if (fromBurst.length >= 2) return fromBurst;
    return [...nodes]
      .sort((a, b) => (b.count || 0) - (a.count || 0))
      .slice(0, 5)
      .map((n) => ({
        keyword: n.id,
        tag: `${n.count}건`,
        recent7d: n.recent_count || 0,
        sparkline: null,
      }));
  }, [burstKeywords, nodes]);

  const manualLocked = Boolean(selectedKeyword || selectedEdgeId);

  const director = useAutoDirector({
    items: directorQueue,
    enabled: !calmMode && stageMode === 'graph',
    paused: manualLocked || inspectorHovered,
    intervalMs: 9000,
  });

  useEffect(() => {
    if (onAutoDirectorChange) {
      onAutoDirectorChange({
        active: director.active,
        progress: director.progress,
      });
    }
  }, [director.active, director.progress, onAutoDirectorChange]);

  useEffect(() => {
    return () => {
      if (onAutoDirectorChange) onAutoDirectorChange({ active: false, progress: 0 });
    };
  }, [onAutoDirectorChange]);

  const effectiveKeyword =
    selectedKeyword || (director.active ? director.currentItem?.keyword || null : null);

  const selectedNodeObj = useMemo(
    () => (effectiveKeyword ? nodes.find((n) => n.id === effectiveKeyword) || null : null),
    [effectiveKeyword, nodes]
  );

  const selectedEdgeObj = useMemo(
    () => (selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) || null : null),
    [selectedEdgeId, edges]
  );

  const topKeywords = useMemo(
    () => [...nodes].sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 8),
    [nodes]
  );
  const maxTopKwCount = useMemo(
    () => Math.max(...topKeywords.map((n) => n.count || 1), 1),
    [topKeywords]
  );

  // 지역 카운트 맵 (stats.regions + trends.regional_top 합성)
  const regionCounts = useMemo(() => {
    const map = { ...(stats?.regions || {}) };
    (trends?.regional_top || []).forEach((r) => {
      if (r.region && typeof r.count === 'number') map[r.region] = r.count;
    });
    return map;
  }, [stats, trends]);

  const totalDocs = trends?.total_docs ?? stats?.total_count ?? 0;
  const koreanCount = trends?.korean_count ?? stats?.korean_count ?? 0;
  const globalCount = trends?.global_count ?? stats?.global_count ?? 0;
  const highImpactCount = trends?.high_impact_count ?? 0;
  const highImpactPct = totalDocs > 0 ? Math.round((highImpactCount / totalDocs) * 100) : 0;
  const koreanPct = totalDocs > 0 ? Math.round((koreanCount / totalDocs) * 100) : 0;

  const hasFilter =
    selectedCategory !== '전체' ||
    selectedDocType !== '전체' ||
    selectedRegion !== '전체' ||
    selectedSchoolLevel !== '전체' ||
    selectedImpactLevel !== '전체' ||
    selectedFacet !== 'all' ||
    Boolean(selectedDaysAgo);

  const handleSelectKeyword = (kw) => {
    setSelectedEdgeId(null);
    setSelectedKeyword((prev) => (prev === kw ? null : kw));
  };

  const handleSelectEdge = (edge) => {
    setSelectedKeyword(null);
    const id = edge?.id || null;
    setSelectedEdgeId((prev) => (prev && prev === id ? null : id));
  };

  const inspectorBody = selectedEdgeObj ? (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="hud-mono-label text-[var(--accent)]">
            LINK · {selectedEdgeObj.weight} DOCS
          </div>
          <h3 className="mt-1 text-[14px] font-bold text-[var(--text-primary)] leading-snug">
            {selectedEdgeObj.sourceId || selectedEdgeObj.source} ↔{' '}
            {selectedEdgeObj.targetId || selectedEdgeObj.target}
          </h3>
        </div>
        <Button
          variant="ghost"
          size="iconXs"
          onClick={() => setSelectedEdgeId(null)}
          aria-label="락온 해제"
        >
          <X size={14} />
        </Button>
      </div>
      <div className="flex flex-col gap-1.5">
        {(selectedEdgeObj.sample_docs || []).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
            className="hud-row w-full rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-2.5 text-left"
          >
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--text-muted)]">
              <span className="truncate font-sans font-semibold text-[var(--accent)]">
                {shortenSourceName(d.source_name)}
              </span>
              <span className="shrink-0">{d.published_date}</span>
            </div>
            <div className="line-clamp-2 text-[12px] font-medium leading-snug text-[var(--text-primary)]">
              {d.title}
            </div>
          </button>
        ))}
      </div>
    </div>
  ) : selectedNodeObj ? (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{
                backgroundColor: TONE_COLORS[(selectedNodeObj.cluster || 0) % TONE_COLORS.length],
              }}
            />
            <span className="hud-mono-label text-[var(--accent)]">
              {manualLocked ? 'TARGET LOCKED' : 'AUTO SPOTLIGHT'}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 flex-wrap">
            <h3 className="text-[16px] font-extrabold tracking-[-0.02em] text-[var(--text-primary)]">
              #{selectedNodeObj.label}
            </h3>
            <Badge variant="accent" size="xs" className="font-mono tabular-nums">
              {selectedNodeObj.count}건
            </Badge>
            {selectedNodeObj.facet_label && (
              <Badge variant="outline" size="xs">
                {selectedNodeObj.facet_label}
              </Badge>
            )}
            {selectedNodeObj.is_bridge && (
              <Badge variant="signal" size="xs">
                HUB
              </Badge>
            )}
          </div>
        </div>
        {manualLocked && (
          <Button
            variant="ghost"
            size="iconXs"
            onClick={() => setSelectedKeyword(null)}
            aria-label="락온 해제"
          >
            <X size={14} />
          </Button>
        )}
      </div>

      {/* 연관 키워드 칩 */}
      {selectedNodeObj.related && selectedNodeObj.related.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="hud-mono-label text-[var(--text-dim)]">CO-OCCURRENCE</span>
          <div className="flex flex-wrap gap-1">
            {selectedNodeObj.related.slice(0, 8).map((r) => (
              <button
                key={r.keyword}
                type="button"
                onClick={() => setSelectedKeyword(r.keyword)}
                className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
              >
                <span>{r.keyword}</span>
                <span className="font-mono text-[9.5px] text-[var(--text-dim)] tabular-nums">
                  {r.weight}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 관련 정책 문서 */}
      <div className="flex items-center justify-between">
        <span className="hud-mono-label text-[var(--text-dim)]">DOSSIERS</span>
        <span className="text-[10.5px] font-medium text-[var(--text-muted)]">
          {getCategoryLabel(selectedNodeObj.category)}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
        {(selectedNodeObj.top_docs || []).slice(0, 5).map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
            className="hud-row w-full rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-2.5 text-left"
          >
            <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--text-muted)]">
              <span className="truncate font-sans font-semibold text-[var(--accent)]">
                {shortenSourceName(d.source_name)}
              </span>
              <span className="shrink-0">{d.published_date}</span>
            </div>
            <div className="line-clamp-2 text-[12px] font-medium leading-snug text-[var(--text-primary)]">
              {d.title}
            </div>
          </button>
        ))}
      </div>

      <Button
        variant="primary"
        size="sm"
        className="mt-auto w-full shrink-0"
        onClick={() => onFilterFeedByKeyword && onFilterFeedByKeyword(selectedNodeObj.label)}
      >
        <span>#{selectedNodeObj.label} 피드 보기</span>
        <ArrowRight size={13} />
      </Button>
    </div>
  ) : (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="hud-mono-label text-[var(--accent)]">TOP SIGNALS</span>
        <span className="hud-mono-label text-[var(--text-dim)]">{nodes.length} NODES</span>
      </div>

      <div className="flex flex-col gap-1">
        {topKeywords.map((node, idx) => {
          const pct = Math.max(8, Math.round(((node.count || 1) / maxTopKwCount) * 100));
          const tone = TONE_COLORS[(node.cluster || 0) % TONE_COLORS.length];
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setSelectedKeyword(node.id)}
              className="group relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-[8px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 rounded-[8px] opacity-[0.1]"
                style={{ width: `${pct}%`, backgroundColor: tone }}
              />
              <span className="relative z-10 flex items-center gap-2 min-w-0">
                <span className="w-4 font-mono text-[10px] font-bold text-[var(--text-dim)] tabular-nums">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: tone }} />
                <span className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                  {node.label}
                </span>
              </span>
              <span className="relative z-10 shrink-0 font-mono text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">
                {node.count}
              </span>
            </button>
          );
        })}
      </div>

      {Array.isArray(trends?.high_impact_docs) && trends.high_impact_docs.length > 0 && (
        <div className="mt-auto flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 hud-mono-label text-[var(--status-alert)]">
              <Sparkles size={11} />
              <span>HIGH PRIORITY</span>
            </span>
            <span className="font-mono text-[10px] text-[var(--text-dim)]">
              {trends.high_impact_docs.length}
            </span>
          </div>
          {trends.high_impact_docs.slice(0, 3).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
              className="hud-row rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-2.5 py-2 text-left"
            >
              <div className="line-clamp-1 text-[12px] font-semibold text-[var(--text-primary)]">
                {d.title}
              </div>
              <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
                <span className="font-sans">{shortenSourceName(d.source_name)}</span>
                <span>{d.published_date}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      {/* 중앙 메인 홀로그래픽 캔버스 */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
        {/* 좌상단 플로팅 렌즈 스위치 + 단일 필터 팝오버 */}
        <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
          <div
            role="tablist"
            aria-label="중앙 무대 모드"
            className="inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] p-0.5 backdrop-blur-xl shadow-[var(--shadow-sm)]"
          >
            {STAGE_MODES.map((item) => {
              const Icon = item.icon;
              const active = stageMode === item.id;
              return (
                <AppTooltip key={item.id} content={item.label} side="bottom">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={item.label}
                    onClick={() => setStageMode(item.id)}
                    className={cn(
                      'relative inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-medium transition-colors',
                      active
                        ? 'text-[var(--accent)] font-semibold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {active && (
                      <m.span
                        layoutId="cmd-stage-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 rounded-[7px] border border-[var(--accent-border)] bg-[var(--accent-soft)]"
                      />
                    )}
                    <Icon size={13.5} className="relative z-10" />
                    <span className="relative z-10 hidden sm:inline">{item.label}</span>
                  </button>
                </AppTooltip>
              );
            })}
          </div>

          {setKeywordMode && (stageMode === 'graph' || stageMode === 'cloud') && (
            <div
              role="group"
              aria-label="키워드 추출 모드"
              className="hidden md:inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] p-0.5 backdrop-blur-xl shadow-[var(--shadow-sm)]"
            >
              {[
                { id: 'policy', label: '정책어' },
                { id: 'broad', label: '확장' },
              ].map((m) => {
                const active = keywordMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setKeywordMode(m.id)}
                    className={cn(
                      'h-7 rounded-[7px] px-2 text-[11px] font-semibold transition-colors',
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          )}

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
            keywordMode={keywordMode}
            setKeywordMode={setKeywordMode}
            selectedFacet={selectedFacet}
            setSelectedFacet={setSelectedFacet}
            facets={facetDist}
            categoryCounts={stats?.categories || {}}
            onResetFilters={onResetFilters}
          />

          {hasFilter && (
            <AppTooltip content="필터 초기화">
              <button
                type="button"
                onClick={onResetFilters}
                aria-label="필터 초기화"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] text-[var(--text-muted)] backdrop-blur-xl hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
              >
                <RotateCcw size={13} />
              </button>
            </AppTooltip>
          )}

          {loading && (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 hud-mono-label text-[var(--accent)]">
              <Radio size={11} className="hud-breathe" />
              <span>SYNC</span>
            </span>
          )}
        </div>

        {/* 우측 인스펙터 닫혀 있을 때 다시 열기 아이콘 */}
        {!inspectorOpen && (
          <AppTooltip content="인스펙터 패널 열기" side="left">
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              aria-label="인스펙터 패널 열기"
              className="hidden lg:inline-flex absolute top-3 right-3 z-20 h-8 w-8 items-center justify-center rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] text-[var(--text-secondary)] backdrop-blur-xl hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
            >
              <PanelRightOpen size={15} />
            </button>
          </AppTooltip>
        )}

        {/* 무대 본체 */}
        <div className="h-full w-full">
          {stageMode === 'graph' && (
            <KeywordNetworkGraph
              network={trends?.network}
              theme={theme}
              calmMode={calmMode}
              selectedKeyword={effectiveKeyword}
              selectedEdge={selectedEdgeObj}
              minEdge={minEdge}
              onChangeMinEdge={setMinEdge}
              topN={graphTopN}
              onChangeTopN={setGraphTopN}
              includeDocs={includeGraphDocs}
              onToggleIncludeDocs={setIncludeGraphDocs}
              onSelectKeyword={handleSelectKeyword}
              onSelectEdge={handleSelectEdge}
              onClearSelection={() => {
                setSelectedKeyword(null);
                setSelectedEdgeId(null);
              }}
              onOpenPolicyById={onOpenPolicyById}
              hideTopLeftSearch
              fullscreenInspector={inspectorBody}
            />
          )}

          {stageMode === 'map' && (
            <KoreaTacticalMap
              regionCounts={regionCounts}
              activeRegion={selectedRegion !== '전체' ? selectedRegion : null}
              calmMode={calmMode}
              onSelectRegion={(reg) => {
                if (onFilterFeedByRegion) onFilterFeedByRegion(reg);
              }}
            />
          )}

          {stageMode === 'cloud' && (
            <KeywordWordCloud
              words={wordcloud}
              selectedKeyword={effectiveKeyword}
              onSelectKeyword={handleSelectKeyword}
            />
          )}
        </div>

        {/* 좌하단 미니 원형 아크 게이지 3개 (저텍스트 텔레메트리) */}
        <div className="pointer-events-none absolute bottom-12 left-3 z-15 hidden sm:flex items-end gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            <ArcGauge
              value={totalDocs}
              max={Math.max(stats?.total_count || totalDocs, 1)}
              label="DOCS"
              icon={Layers}
              color="var(--accent)"
              size={40}
            />
            <ArcGauge
              value={highImpactCount}
              max={Math.max(totalDocs, 1)}
              unit={`${highImpactPct}%`}
              label="HIGH"
              icon={Sparkles}
              color="var(--status-alert)"
              size={40}
              active={selectedImpactLevel === 'HIGH'}
              onClick={() =>
                setSelectedImpactLevel((v) => (v === 'HIGH' ? '전체' : 'HIGH'))
              }
            />
            <ArcGauge
              value={koreanPct}
              max={100}
              displayValue={`${koreanCount}/${globalCount}`}
              label="KR · GLB"
              icon={Globe2}
              color="var(--signal)"
              size={40}
            />
          </div>
        </div>

        {/* 우하단 급상승 모멘텀 스파크라인 칩 */}
        {burstKeywords.length > 0 && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-15 hidden xl:flex items-center gap-1.5">
            {burstKeywords.slice(0, 4).map((b) => {
              const pts =
                Array.isArray(b.sparkline) && b.sparkline.length > 1
                  ? b.sparkline
                  : [0, 1, 1, 2];
              const maxP = Math.max(...pts, 1);
              const poly = pts
                .map((v, i) => `${(i / (pts.length - 1)) * 34},${13 - (v / maxP) * 11}`)
                .join(' ');
              const isLocked = effectiveKeyword === b.keyword;
              return (
                <button
                  key={b.keyword}
                  type="button"
                  onClick={() => {
                    setStageMode('graph');
                    handleSelectKeyword(b.keyword);
                  }}
                  className={cn(
                    'pointer-events-auto inline-flex items-center gap-2 rounded-[9px] border px-2.5 py-1.5 backdrop-blur-xl transition-colors',
                    isLocked
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-glass-strong)] hover:border-[var(--accent-border)]'
                  )}
                >
                  <Flame size={11} className="shrink-0 text-[var(--status-warm)]" />
                  <span className="text-[11.5px] font-bold text-[var(--text-primary)]">
                    #{b.keyword}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-[var(--status-alert)] tabular-nums">
                    {b.momentum === 'new' ? 'NEW' : `+${Math.round(b.wow_pct)}%`}
                  </span>
                  <svg width="36" height="15" viewBox="0 0 36 15" aria-hidden="true">
                    <polyline
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={poly}
                    />
                  </svg>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 우측 컨텍스트 인스펙터 HUD 패널 */}
      {inspectorOpen && (
        <aside
          aria-label="타겟 텔레메트리 인스펙터"
          onMouseEnter={() => setInspectorHovered(true)}
          onMouseLeave={() => setInspectorHovered(false)}
          className="hidden lg:flex w-[312px] xl:w-[336px] shrink-0 flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)]/85 backdrop-blur-xl"
        >
          {/* 상단 상태 헤더 + 자동 순환 프로그레스 바 */}
          <div className="relative flex h-10 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  manualLocked
                    ? 'bg-[var(--accent)]'
                    : director.active
                      ? 'bg-[var(--signal)] hud-breathe'
                      : 'bg-[var(--text-dim)]'
                )}
              />
              <span className="hud-mono-label text-[var(--text-secondary)]">
                {manualLocked
                  ? 'INSPECTOR · LOCKED'
                  : director.active
                    ? `DIRECTOR · ${director.index + 1}/${directorQueue.length}`
                    : 'TELEMETRY'}
              </span>
            </div>
            <AppTooltip content="패널 접기" side="left">
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                aria-label="인스펙터 패널 접기"
                className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <PanelRightClose size={14} />
              </button>
            </AppTooltip>
            {director.active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[var(--accent)]/80 transition-[width] duration-200 ease-linear"
                style={{ width: `${Math.min(100, director.progress * 100)}%` }}
              />
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5">{inspectorBody}</div>
        </aside>
      )}
    </div>
  );
}
