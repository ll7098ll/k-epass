import React, { useState, useEffect, useCallback } from 'react';
import {
  MapPin,
  Globe2,
  GitBranch,
  Calendar,
  Search,
  Clock,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { getCategoryLabel } from '../../constants/categories';
import { cn } from '../../lib/cn';

const COMPARE_REGION_POOL = [
  '서울', '경기', '인천', '부산', '대구', '울산', '대전', '세종',
  '강원', '충북', '충남', '전북', '광주·전남', '경북', '경남', '제주', '전국/중앙',
];

const LIFECYCLE_COLORS = {
  academic: 'var(--cat-global)',
  research: 'var(--cat-higher)',
  legislation: 'var(--status-alert)',
  press: 'var(--accent)',
  media: 'var(--cat-care)',
};

export default function CompareStudio({
  mode = 'regions', // 'regions' | 'global' | 'lifecycle' | 'calendar'
  selectedDaysAgo = null,
  initialPickedRegion = null,
  onOpenPolicyById,
  onFilterFeedByRegionCategory,
}) {
  const [loading, setLoading] = useState(false);

  // 1. 16개 시도 비교 상태
  const [regionData, setRegionData] = useState(null);
  const [pickedRegions, setPickedRegions] = useState(() => {
    const base = ['서울', '경기', '부산', '경북'];
    if (initialPickedRegion && COMPARE_REGION_POOL.includes(initialPickedRegion) && !base.includes(initialPickedRegion)) {
      return [initialPickedRegion, ...base.slice(0, 3)];
    }
    return base;
  });
  const [regionKeyword, setRegionKeyword] = useState('');

  // 2. 국내 vs 해외 비교 상태
  const [globalData, setGlobalData] = useState(null);
  const [selectedDomain, setSelectedDomain] = useState('AI/디지털 교육');

  // 3. 정책 생애주기 상태
  const [lifecycleData, setLifecycleData] = useState(null);
  const [lifecycleKw, setLifecycleKw] = useState('');

  // 4. 정책 일정 캘린더 상태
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

  if (mode === 'regions') {
    const domains = regionData?.domains || [];
    const heatmap = regionData?.heatmap || [];
    const maxCell = regionData?.max_cell || 1;
    const sideBySide = regionData?.side_by_side || [];

    return (
      <div className="flex flex-col gap-4">
        {/* 상단 컨트롤 */}
        <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <MapPin size={15} className="text-[var(--accent)]" />
                <span>전국 16개 시도교육청 × 11대 정책 확산 히트맵</span>
              </h2>
              <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                셀을 클릭하면 해당 시도·분야의 정책 목록으로 바로 이동합니다. 아래에서 최대 4개 지역을 선택해 나란히 비교하세요.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 h-8.5 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5">
                <Search size={13} className="text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={regionKeyword}
                  onChange={(e) => setRegionKeyword(e.target.value)}
                  placeholder="특정 의제 필터 (예: 늘봄, AI)"
                  className="w-[175px] bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
              </div>
              {regionKeyword && (
                <Button variant="ghost" size="xs" onClick={() => setRegionKeyword('')}>
                  초기화
                </Button>
              )}
            </div>
          </div>

          {/* 히트맵 테이블 */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)]">
                  <th className="sticky left-0 z-10 bg-[var(--bg-surface)] py-2 pr-3 text-left font-bold min-w-[84px]">
                    지역/기관
                  </th>
                  <th className="px-1.5 py-2 text-center font-bold">합계</th>
                  {domains.map((dom) => (
                    <th key={dom} className="px-1.5 py-2 text-center font-semibold whitespace-nowrap">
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
                    <td className="sticky left-0 z-10 bg-[var(--bg-surface)] py-1.5 pr-3 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                      {row.region}
                    </td>
                    <td className="px-1.5 py-1.5 text-center font-bold text-[var(--text-secondary)]">
                      {row.total}
                    </td>
                    {row.cells.map((cell) => {
                      const intensity = cell.count > 0 ? Math.max(0.14, cell.count / maxCell) : 0;
                      return (
                        <td key={cell.domain} className="p-1 text-center">
                          <button
                            type="button"
                            disabled={cell.count === 0}
                            onClick={() =>
                              onFilterFeedByRegionCategory &&
                              onFilterFeedByRegionCategory(row.region, cell.domain)
                            }
                            title={`${row.region} · ${getCategoryLabel(cell.domain)}: ${cell.count}건`}
                            className={cn(
                              'h-7 w-full min-w-[36px] rounded-[6px] text-[11px] font-semibold transition-transform',
                              cell.count > 0
                                ? 'cursor-pointer hover:scale-105 text-[var(--text-primary)]'
                                : 'cursor-default text-[var(--text-dim)]/50 bg-[var(--bg-canvas)]'
                            )}
                            style={
                              cell.count > 0
                                ? {
                                    backgroundColor: `color-mix(in oklab, var(--accent) ${Math.round(
                                      intensity * 62
                                    )}%, var(--bg-canvas))`,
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
        </section>

        {/* 최대 4개 지역 나란히 비교 */}
        <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14.5px] font-bold text-[var(--text-primary)]">
              시도교육청 나란히 비교 (최대 4곳 선택)
            </h3>
            <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {pickedRegions.length} / 4 선택됨
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {COMPARE_REGION_POOL.map((reg) => {
              const active = pickedRegions.includes(reg);
              return (
                <button
                  key={reg}
                  type="button"
                  onClick={() => toggleRegionPick(reg)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors',
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white font-semibold'
                      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
                  )}
                >
                  {reg}
                </button>
              );
            })}
          </div>

          {loading && !regionData ? (
            <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">비교 데이터를 분석 중입니다...</div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {sideBySide.map((col) => (
                <div
                  key={col.region}
                  className="rounded-[13px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                    <span className="text-[14px] font-extrabold text-[var(--text-primary)]">{col.region}</span>
                    <div className="flex items-center gap-1 tabular-nums">
                      <Badge variant="neutral" size="xs">{col.total_count}건</Badge>
                      {col.high_impact_count > 0 && (
                        <Badge variant="alert" size="xs">주요 {col.high_impact_count}</Badge>
                      )}
                    </div>
                  </div>

                  {col.top_keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {col.top_keywords.slice(0, 5).map((kw) => (
                        <span
                          key={kw.keyword}
                          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                        >
                          #{kw.keyword} ({kw.count})
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    {col.latest_docs.length === 0 ? (
                      <p className="text-[12px] text-[var(--text-muted)] py-3 text-center">해당 조건 자료 없음</p>
                    ) : (
                      col.latest_docs.slice(0, 4).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                          className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-left transition-colors hover:border-[var(--accent-border)]"
                        >
                          <div className="line-clamp-2 text-[12px] font-medium leading-snug text-[var(--text-primary)]">
                            {d.title}
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[10.5px] text-[var(--text-muted)] tabular-nums">
                            <span>{getCategoryLabel(d.category)}</span>
                            <span>{d.published_date}</span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (mode === 'global') {
    const overview = globalData?.domain_overview || [];
    const domSide = globalData?.domestic || { count: 0, top_keywords: [], highlights: [] };
    const globSide = globalData?.global || { count: 0, top_keywords: [], countries: [], highlights: [] };
    const shared = globalData?.shared_concepts || [];

    return (
      <div className="flex flex-col gap-4">
        <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] flex flex-col gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Globe2 size={15} className="text-[var(--signal)]" />
              <span>국내 vs 해외 동일 주제 정책 벤치마킹 보드</span>
            </h2>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
              직교 분류 및 한·영 교차 온톨로지 매핑으로 동일 교육정책 영역의 한국과 글로벌(11개국·OECD·UNESCO·arXiv) 동향을 대조합니다.
            </p>
          </div>

          {/* 11대 실질 도메인 선택 필 */}
          <div className="flex flex-wrap gap-1.5">
            {overview.map((item) => {
              const active = (globalData?.active_domain || selectedDomain) === item.domain;
              return (
                <button
                  key={item.domain}
                  type="button"
                  onClick={() => setSelectedDomain(item.domain)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors tabular-nums',
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white font-semibold'
                      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
                  )}
                >
                  <span>{getCategoryLabel(item.domain)}</span>
                  <span className={cn('text-[10.5px]', active ? 'text-white/80' : 'text-[var(--text-muted)]')}>
                    국내 {item.domestic_count} · 해외 {item.global_count}
                  </span>
                </button>
              );
            })}
          </div>

          {shared.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
              <span className="text-[11.5px] font-bold text-[var(--text-muted)] mr-1">한·영 공통 핵심 개념</span>
              {shared.map((sc) => (
                <Badge key={sc.global_term} variant="accent" size="xs" className="tabular-nums">
                  {sc.domestic_term} ↔ {sc.global_term} ({sc.domestic_count}/{sc.global_count})
                </Badge>
              ))}
            </div>
          )}
        </section>

        {/* 좌우 대조 2열 */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 좌측: 대한민국 */}
          <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <div className="flex items-center gap-2">
                <Badge variant="accent" size="sm">대한민국 (중앙·시도·국책연구)</Badge>
                <span className="text-[13px] font-bold text-[var(--text-primary)] tabular-nums">{domSide.count}건</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {domSide.top_keywords.map((k) => (
                <span key={k.keyword} className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)]">
                  #{k.keyword} {k.count}
                </span>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {domSide.highlights.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">국내 자료가 없습니다.</p>
              ) : (
                domSide.highlights.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                    className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left transition-colors hover:border-[var(--accent-border)]"
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span className="font-semibold text-[var(--accent)]">{d.source_name} · {d.region}</span>
                      <span>{d.published_date}</span>
                    </div>
                    <div className="line-clamp-2 text-[13px] font-semibold text-[var(--text-primary)]">{d.title}</div>
                  </button>
                ))
              )}
            </div>
          </section>

          {/* 우측: 해외 · 국제기구 */}
          <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <div className="flex items-center gap-2">
                <Badge variant="signal" size="sm">해외 11개국 · OECD · UNESCO · arXiv</Badge>
                <span className="text-[13px] font-bold text-[var(--text-primary)] tabular-nums">{globSide.count}건</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(globSide.countries || []).slice(0, 6).map((c) => (
                <Badge key={c.region} variant="outline" size="xs" className="tabular-nums">
                  {c.region} {c.count}
                </Badge>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              {globSide.highlights.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">해당 실질 영역의 해외 자료가 아직 없습니다.</p>
              ) : (
                globSide.highlights.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                    className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left transition-colors hover:border-[var(--accent-border)]"
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span className="font-semibold text-[var(--signal)]">{d.source_name} · {d.region}</span>
                      <span>{d.published_date}</span>
                    </div>
                    <div className="line-clamp-2 text-[13px] font-semibold text-[var(--text-primary)]">{d.title}</div>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  if (mode === 'lifecycle') {
    const lanes = lifecycleData?.lanes || [];
    const PRESET_TOPICS = ['AI', '수능', '늘봄', '교원', '대학', '학교폭력', '교육과정'];
    return (
      <div className="flex flex-col gap-4">
        <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <GitBranch size={15} className="text-[var(--accent)]" />
                <span>정책 생애주기 5단계 확산 타임라인 (Policy-to-Evidence Chain)</span>
              </h2>
              <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
                학술·선행연구 → 국책연구 → 입법·법령 → 교육부·시도 시행 → 교육언론 반응까지 정책이 확산되는 5단계를 한눈에 추적합니다.
              </p>
            </div>
            <div className="flex items-center gap-1.5 h-8.5 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5">
              <Search size={13} className="text-[var(--text-muted)]" />
              <input
                type="text"
                value={lifecycleKw}
                onChange={(e) => setLifecycleKw(e.target.value)}
                placeholder="의제 키워드 입력 (전체 또는 검색)"
                className="w-[200px] bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] font-medium text-[var(--text-muted)] mr-1">추천 의제:</span>
            <button
              type="button"
              onClick={() => setLifecycleKw('')}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-[11.5px]',
                !lifecycleKw
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                  : 'border-[var(--border-default)] text-[var(--text-secondary)]'
              )}
            >
              전체
            </button>
            {PRESET_TOPICS.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => setLifecycleKw(kw)}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11.5px]',
                  lifecycleKw === kw
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                    : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--accent-border)]'
                )}
              >
                #{kw}
              </button>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          {lanes.map((lane) => (
            <div
              key={lane.id}
              className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-xs)] flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                    style={{ backgroundColor: LIFECYCLE_COLORS[lane.id] || 'var(--accent)' }}
                  >
                    {lane.step}
                  </span>
                  <span className="truncate text-[12.5px] font-bold text-[var(--text-primary)]">{lane.label}</span>
                </div>
                <Badge variant="neutral" size="xs" className="tabular-nums shrink-0">{lane.count}건</Badge>
              </div>
              {lane.first_date && (
                <div className="text-[10.5px] text-[var(--text-muted)] tabular-nums">
                  {lane.first_date} ~ {lane.last_date}
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                {lane.docs.length === 0 ? (
                  <p className="py-5 text-center text-[11.5px] text-[var(--text-muted)]">포착된 자료 없음</p>
                ) : (
                  lane.docs.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                      className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-left transition-colors hover:border-[var(--accent-border)]"
                    >
                      <div className="mb-0.5 flex items-center justify-between text-[10.5px] text-[var(--text-muted)] tabular-nums">
                        <span className="truncate font-semibold text-[var(--text-secondary)]">{d.source_name}</span>
                        <span className="shrink-0">{d.published_date}</span>
                      </div>
                      <div className="line-clamp-2 text-[12px] font-medium leading-snug text-[var(--text-primary)]">
                        {d.title}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // mode === 'calendar'
  const events = calendarData?.events || [];
  return (
    <section className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Calendar size={15} className="text-[var(--accent)]" />
            <span>교육정책 주요 일정 · 입법·시행 캘린더</span>
          </h2>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            본문·첨부 공문서에서 자동 추출한 시행·마감 기준일과 주요 입법·정책 발표 일정을 시간순으로 확인합니다.
          </p>
        </div>
        <div className="flex items-center gap-1.5 tabular-nums">
          <Badge variant="alert" size="xs">추출 마감일 {calendarData?.deadline_count ?? 0}건</Badge>
          <Badge variant="neutral" size="xs">전체 일정 {events.length}건</Badge>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">표시할 주요 정책 일정이 없습니다.</div>
      ) : (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {events.slice(0, 30).map((ev, idx) => (
            <button
              key={`${ev.doc_id}-${ev.kind}-${idx}`}
              type="button"
              onClick={() => onOpenPolicyById && onOpenPolicyById(ev.doc_id)}
              className="flex items-start gap-3 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)]"
            >
              <div className="flex shrink-0 flex-col items-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-center tabular-nums min-w-[74px]">
                <span className="text-[10px] font-semibold text-[var(--text-muted)]">{ev.date.slice(0, 7)}</span>
                <span className="text-[16px] font-extrabold text-[var(--text-primary)] leading-tight">
                  {ev.date.slice(8, 10) || '--'}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={ev.kind === 'deadline' ? 'alert' : ev.kind === 'legislation' ? 'signal' : 'accent'}
                    size="xs"
                  >
                    <Clock size={10} />
                    <span>{ev.label}</span>
                  </Badge>
                  <span className="truncate text-[11px] font-semibold text-[var(--text-secondary)]">
                    {ev.source_name}
                  </span>
                  {ev.budget_text && (
                    <Badge variant="neutral" size="xs">{ev.budget_text}</Badge>
                  )}
                </div>
                <div className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
                  {ev.title}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
