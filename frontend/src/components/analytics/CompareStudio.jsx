import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Map as MapIcon, Grid3X3, Search, X } from 'lucide-react';
import KoreaTacticalMap from './KoreaTacticalMap';
import GlobalArcRadar from './GlobalArcRadar';
import LifecyclePipeline from './LifecyclePipeline';
import CalendarRadar from './CalendarRadar';
import { apiFetch } from '../../api/client';
import { Badge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import { getCategoryLabel } from '../../constants/categories';
import { cn } from '../../lib/cn';

/**
 * Spatial Intelligence 4대 비교 렌즈 컨트롤러
 * - regions: 대한민국 16개 시도 전술 SVG 맵 (히트매트릭스 1-클릭 토글) + 우측 4지역 비교 슬롯
 * - global: KR ↔ 해외 아크 레이더
 * - lifecycle: 5단계 에너지 파이프라인
 * - calendar: D-Day 카운트다운 레이더
 */
export default function CompareStudio({
  mode = 'regions',
  selectedDaysAgo = null,
  calmMode = false,
  onOpenPolicyById,
  onFilterFeedByRegionCategory,
}) {
  const [loading, setLoading] = useState(false);

  // 1. 지역 비교 상태
  const [regionData, setRegionData] = useState(null);
  const [pickedRegions, setPickedRegions] = useState(['서울', '경기', '부산', '경북']);
  const [regionKeyword, setRegionKeyword] = useState('');
  const [regionViewMode, setRegionViewMode] = useState('map'); // 'map' | 'matrix'

  // 2. 글로벌 비교 상태
  const [globalData, setGlobalData] = useState(null);
  const [selectedDomain, setSelectedDomain] = useState('AI/디지털 교육');

  // 3. 정책 생애주기 상태
  const [lifecycleData, setLifecycleData] = useState(null);
  const [lifecycleKw, setLifecycleKw] = useState('');

  // 4. 일정 캘린더 상태
  const [calendarData, setCalendarData] = useState(null);

  const loadRegions = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (pickedRegions.length > 0) p.append('regions', pickedRegions.join(','));
      if (regionKeyword.trim()) p.append('keyword', regionKeyword.trim());
      if (selectedDaysAgo) p.append('days_ago', String(selectedDaysAgo));
      const res = await apiFetch(`/api/analytics/compare/regions?${p.toString()}`);
      if (res.ok) setRegionData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [pickedRegions, regionKeyword, selectedDaysAgo]);

  const loadGlobal = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (selectedDomain) p.append('domain', selectedDomain);
      if (selectedDaysAgo) p.append('days_ago', String(selectedDaysAgo));
      const res = await apiFetch(`/api/analytics/compare/global?${p.toString()}`);
      if (res.ok) setGlobalData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [selectedDomain, selectedDaysAgo]);

  const loadLifecycle = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (lifecycleKw.trim()) p.append('keyword', lifecycleKw.trim());
      if (selectedDaysAgo) p.append('days_ago', String(selectedDaysAgo));
      const res = await apiFetch(`/api/analytics/lifecycle?${p.toString()}`);
      if (res.ok) setLifecycleData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [lifecycleKw, selectedDaysAgo]);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/calendar?days_window=${selectedDaysAgo || 120}`);
      if (res.ok) setCalendarData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [selectedDaysAgo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (mode === 'regions') loadRegions();
      else if (mode === 'global') loadGlobal();
      else if (mode === 'lifecycle') loadLifecycle();
      else if (mode === 'calendar') loadCalendar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [mode, loadRegions, loadGlobal, loadLifecycle, loadCalendar]);

  const toggleRegionPick = (reg) => {
    setPickedRegions((prev) => {
      if (prev.includes(reg)) {
        return prev.length > 1 ? prev.filter((r) => r !== reg) : prev;
      }
      if (prev.length >= 4) return [...prev.slice(1), reg];
      return [...prev, reg];
    });
  };

  const mapCounts = useMemo(() => {
    const counts = {};
    const highs = {};
    (regionData?.heatmap || []).forEach((row) => {
      counts[row.region] = row.total || 0;
    });
    (regionData?.side_by_side || []).forEach((col) => {
      highs[col.region] = col.high_impact_count || 0;
    });
    return { counts, highs };
  }, [regionData]);

  if (mode === 'regions') {
    const domains = regionData?.domains || [];
    const heatmap = regionData?.heatmap || [];
    const maxCell = regionData?.max_cell || 1;
    const sideBySide = regionData?.side_by_side || [];

    return (
      <div className="flex h-full min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* 좌측 54%: 전술 지도 ↔ 히트 매트릭스 */}
        <div className="relative flex-1 min-w-0 min-h-[360px] flex flex-col overflow-hidden">
          {/* 상단 미니 플로팅 툴바 */}
          <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-0.5 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] p-0.5 backdrop-blur-xl">
              <AppTooltip content="전술 지도 보기">
                <button
                  type="button"
                  onClick={() => setRegionViewMode('map')}
                  aria-label="전술 지도"
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-[7px] px-2.5 text-[11px] font-semibold transition-colors',
                    regionViewMode === 'map'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <MapIcon size={12.5} />
                  <span>맵</span>
                </button>
              </AppTooltip>
              <AppTooltip content="히트 매트릭스 보기">
                <button
                  type="button"
                  onClick={() => setRegionViewMode('matrix')}
                  aria-label="히트 매트릭스"
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-[7px] px-2.5 text-[11px] font-semibold transition-colors',
                    regionViewMode === 'matrix'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Grid3X3 size={12.5} />
                  <span>매트릭스</span>
                </button>
              </AppTooltip>
            </div>

            <div className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] px-2.5 backdrop-blur-xl">
              <Search size={12} className="text-[var(--text-muted)]" />
              <input
                id="compare-region-keyword"
                name="region_keyword"
                type="text"
                value={regionKeyword}
                onChange={(e) => setRegionKeyword(e.target.value)}
                placeholder="의제 필터 (늘봄, AI...)"
                aria-label="지역 의제 필터"
                className="w-[130px] sm:w-[155px] bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {regionKeyword && (
                <button
                  type="button"
                  onClick={() => setRegionKeyword('')}
                  aria-label="지우기"
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>

          {regionViewMode === 'map' ? (
            <KoreaTacticalMap
              regionCounts={mapCounts.counts}
              highCounts={mapCounts.highs}
              selectedRegions={pickedRegions}
              onSelectRegion={toggleRegionPick}
              calmMode={calmMode}
              controlsClassName="top-14 right-3"
            />
          ) : (
            <div className="h-full overflow-auto pt-14 px-3.5 pb-6 bg-[var(--bg-canvas)]">
              <table className="w-full border-collapse font-mono text-[11px] tabular-nums">
                <thead>
                  <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)]">
                    <th className="sticky left-0 z-10 bg-[var(--bg-canvas)] py-2 pr-2 text-left font-sans font-bold min-w-[76px]">
                      시도
                    </th>
                    <th className="px-1.5 py-2 text-center font-bold">SUM</th>
                    {domains.map((dom) => (
                      <th key={dom} className="px-1 py-2 text-center font-sans text-[10.5px] whitespace-nowrap">
                        {getCategoryLabel(dom)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmap.map((row) => (
                    <tr
                      key={row.region}
                      className="border-b border-[var(--border-subtle)]/70 hover:bg-[var(--bg-hover)]/40"
                    >
                      <td className="sticky left-0 z-10 bg-[var(--bg-canvas)] py-1 pr-2 font-sans font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleRegionPick(row.region)}
                          className={cn(
                            'hover:text-[var(--accent)]',
                            pickedRegions.includes(row.region) && 'text-[var(--accent)]'
                          )}
                        >
                          {row.region}
                        </button>
                      </td>
                      <td className="px-1.5 py-1 text-center font-bold text-[var(--text-secondary)]">
                        {row.total}
                      </td>
                      {row.cells.map((cell) => {
                        const intensity = cell.count > 0 ? Math.max(0.18, cell.count / maxCell) : 0;
                        return (
                          <td key={cell.domain} className="p-0.5 text-center">
                            <button
                              type="button"
                              disabled={cell.count === 0}
                              onClick={() =>
                                onFilterFeedByRegionCategory &&
                                onFilterFeedByRegionCategory(row.region, cell.domain)
                              }
                              title={`${row.region} · ${getCategoryLabel(cell.domain)}: ${cell.count}건`}
                              className={cn(
                                'h-6 w-full min-w-[30px] rounded-[5px] text-[10.5px] font-semibold transition-transform',
                                cell.count > 0
                                  ? 'cursor-pointer hover:scale-105 text-[var(--text-primary)]'
                                  : 'cursor-default text-[var(--text-dim)]/40 bg-[var(--bg-surface)]/50'
                              )}
                              style={
                                cell.count > 0
                                  ? {
                                      backgroundColor: `color-mix(in oklch, var(--accent) ${Math.round(
                                        intensity * 62
                                      )}%, var(--bg-surface))`,
                                    }
                                  : undefined
                              }
                            >
                              {cell.count > 0 ? cell.count : '·'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 우측 46%: 선택 4개 지역 실시간 비교 텔레메트리 */}
        <aside className="w-full lg:w-[430px] xl:w-[480px] shrink-0 overflow-y-auto border-t lg:border-t-0 lg:border-l border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3 pb-20 md:pb-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="hud-mono-label text-[var(--accent)]">
              LOCKED REGIONS ({pickedRegions.length}/4)
            </span>
            <span className="text-[10.5px] text-[var(--text-dim)]">지도 클릭으로 비교 교체</span>
          </div>

          {loading && !regionData ? (
            <div className="py-12 text-center font-mono text-[11.5px] text-[var(--text-muted)]">
              ANALYZING REGIONS...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {sideBySide.map((col) => (
                <div
                  key={col.region}
                  className="rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)]/85 p-2.5 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                    <span className="text-[13px] font-bold text-[var(--text-primary)]">
                      {col.region}
                    </span>
                    <div className="flex items-center gap-1 font-mono">
                      <Badge variant="accent" size="xs">
                        {col.total_count}
                      </Badge>
                      {col.high_impact_count > 0 && (
                        <Badge variant="alert" size="xs">
                          H {col.high_impact_count}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {col.top_keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {col.top_keywords.slice(0, 4).map((kw) => (
                        <span
                          key={kw.keyword}
                          className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
                        >
                          #{kw.keyword}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col gap-1">
                    {col.latest_docs.slice(0, 3).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                        className="hud-row rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-2 py-1.5 text-left"
                      >
                        <div className="line-clamp-1 text-[11.5px] font-medium text-[var(--text-primary)]">
                          {d.title}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between font-mono text-[9.5px] text-[var(--text-muted)]">
                          <span className="font-sans">{getCategoryLabel(d.category)}</span>
                          <span>{d.published_date}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    );
  }

  if (mode === 'global') {
    return (
      <GlobalArcRadar
        globalData={globalData}
        selectedDomain={selectedDomain}
        setSelectedDomain={setSelectedDomain}
        onOpenPolicyById={onOpenPolicyById}
        calmMode={calmMode}
      />
    );
  }

  if (mode === 'lifecycle') {
    return (
      <LifecyclePipeline
        lifecycleData={lifecycleData}
        lifecycleKw={lifecycleKw}
        setLifecycleKw={setLifecycleKw}
        onOpenPolicyById={onOpenPolicyById}
        calmMode={calmMode}
      />
    );
  }

  return <CalendarRadar calendarData={calendarData} onOpenPolicyById={onOpenPolicyById} />;
}
