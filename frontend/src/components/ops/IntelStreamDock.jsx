import React, { useMemo, useState } from 'react';
import {
  Crosshair,
  Sparkles,
  Bookmark,
  ArrowRight,
  PanelRightClose,
  PanelRightOpen,
  X,
  FileText,
  Radio,
  Globe2,
  Building2,
  Paperclip,
} from 'lucide-react';
import {
  getCategoryLabel,
  getCategoryColorVar,
  DOC_TYPE_LABEL,
} from '../../constants/categories';
import { resolveRegionNode, isGlobalRegion } from '../../data/geo/geoRegistry';
import { cn } from '../../lib/cn';

function shortRelativeDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec >= 0 && diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}분 전`;
  if (diffSec >= 0 && diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`;
  return String(iso).slice(5, 10);
}

/**
 * 우측 상황실 라이브 인텔 스트림 & TARGET LOCKED 지역 브리핑 독 (348px ↔ 44px 접이식).
 */
export default function IntelStreamDock({
  collapsed = false,
  onToggleCollapse,
  documents = [],
  bookmarks = [],
  trends = null,
  liveEvents = [],
  selectedRegion = '전체',
  onClearRegion,
  selectedCategory = '전체',
  onClearCategory,
  onOpenPolicy,
  onToggleBookmark,
  onOpenFullFeed,
  onGenerateRegionReport,
  playCue,
}) {
  const [tab, setTab] = useState('all'); // 'all' | 'high' | 'saved'

  const isTargetLocked = Boolean(selectedRegion && selectedRegion !== '전체');
  const lockedNode = useMemo(
    () => (isTargetLocked ? resolveRegionNode(selectedRegion) : null),
    [isTargetLocked, selectedRegion]
  );

  // 현재 표시 목록 계산
  const visibleItems = useMemo(() => {
    const base = tab === 'saved' ? bookmarks : documents;
    let filtered = base;
    if (tab === 'high') {
      filtered = base.filter((d) => d.impact_level === 'HIGH');
    }
    if (tab === 'saved' && isTargetLocked) {
      filtered = filtered.filter((d) =>
        selectedRegion === '해외'
          ? isGlobalRegion(d.region)
          : (d.region || '').includes(selectedRegion)
      );
    }
    return filtered.slice(0, 35);
  }, [tab, documents, bookmarks, isTargetLocked, selectedRegion]);

  // 잠긴 지역의 상위 키워드 TOP 5 집계
  const lockedKeywords = useMemo(() => {
    if (!isTargetLocked) return [];
    const counts = new Map();
    documents.forEach((d) => {
      if (!d.keywords) return;
      String(d.keywords)
        .split(',')
        .map((k) => k.trim().replace(/^#/, ''))
        .filter((k) => k.length >= 2)
        .forEach((k) => counts.set(k, (counts.get(k) || 0) + 1));
    });
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [isTargetLocked, documents]);

  const bookmarkSet = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);

  if (collapsed) {
    return (
      <aside
        aria-label="우측 인텔 스트림 독 (접힘)"
        className="ops-dock hud-panel hidden xl:flex flex-col items-center justify-between rounded-[14px] py-3"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="라이브 인텔 피드 펼치기"
          title="인텔 피드 펼치기 (])"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent)] hover:border-[var(--accent)]"
        >
          <PanelRightOpen size={15} />
        </button>

        <div className="flex flex-col items-center gap-3 font-mono text-[10px] font-bold text-[var(--text-muted)]">
          <span className="writing-vertical-rl tracking-[0.14em] text-[var(--signal)]">
            INTEL FEED
          </span>
          <span className="rounded-[5px] bg-[var(--accent-soft)] px-1 py-0.5 text-[var(--accent)] tabular-nums">
            {documents.length}
          </span>
        </div>

        <Radio size={14} className="text-[var(--accent)]" />
      </aside>
    );
  }

  return (
    <aside
      aria-label="실시간 정책 인텔 스트림 및 브리핑"
      className="ops-dock hud-panel hud-corners flex flex-col overflow-hidden rounded-[14px]"
    >
      {/* 상단 헤더 */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Radio size={13.5} className="shrink-0 text-[var(--signal)]" />
          <span className="hud-eyebrow truncate text-[var(--text-primary)]">
            {isTargetLocked ? 'TARGET BRIEFING' : 'LIVE INTEL STREAM'}
          </span>
          <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-[1px] font-mono text-[10px] font-bold text-[var(--accent)] tabular-nums">
            {visibleItems.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="우측 인텔 독 접기"
          title="패널 접기 (])"
          className="hidden xl:inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <PanelRightClose size={14} />
        </button>
      </div>

      {/* 상단 컨텍스트 브리핑 카드 (TARGET LOCKED vs PULSE BRIEF) */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 p-3">
        {isTargetLocked ? (
          <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/55 p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1 font-mono text-[9.5px] font-bold tracking-[0.07em] text-[var(--accent)]">
                  <Crosshair size={10.5} />
                  <span>TARGET LOCKED · {lockedNode?.code || 'SECTOR'}</span>
                </div>
                <h2 className="mt-0.5 text-[14px] font-extrabold text-[var(--text-primary)] truncate">
                  {lockedNode?.label || selectedRegion}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClearRegion}
                aria-label="지역 잠금 해제"
                className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X size={13} />
              </button>
            </div>

            {lockedKeywords.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {lockedKeywords.map(([kw, cnt]) => (
                  <span
                    key={kw}
                    className="rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)] tabular-nums"
                  >
                    #{kw} {cnt}
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onOpenFullFeed && onOpenFullFeed()}
                className="flex-1 inline-flex h-7 items-center justify-center gap-1 rounded-[7px] bg-[var(--accent)] px-2 text-[11px] font-semibold text-[var(--text-inverse)] hover:opacity-90"
              >
                <span>전체 피드</span>
                <ArrowRight size={11} />
              </button>
              <button
                type="button"
                onClick={() => onGenerateRegionReport && onGenerateRegionReport(selectedRegion)}
                className="flex-1 inline-flex h-7 items-center justify-center gap-1 rounded-[7px] border border-[var(--accent-border)] bg-[var(--bg-surface)] px-2 text-[11px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
              >
                <FileText size={11} />
                <span>즉시 보고서</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-bold tracking-[0.07em] text-[var(--accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />
                POLICY PULSE BRIEF
              </span>
              {selectedCategory !== '전체' && (
                <button
                  type="button"
                  onClick={onClearCategory}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]"
                >
                  <span>{getCategoryLabel(selectedCategory)}</span>
                  <X size={9.5} />
                </button>
              )}
            </div>
            <p className="line-clamp-2 text-[12.5px] font-bold leading-[1.45] text-[var(--text-primary)] text-balance-ko">
              {trends?.headline || '전국 16개 시도교육청 및 글로벌 11개국 교육정책을 실시간 관제 중입니다.'}
            </p>
          </div>
        )}

        {/* 빠른 탭 스위치 */}
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
          {[
            { id: 'all', label: '최신 전체' },
            { id: 'high', label: 'HIGH 경보' },
            { id: 'saved', label: `저장함 ${bookmarks.length}` },
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (playCue) playCue('tick');
                  setTab(t.id);
                }}
                className={cn(
                  'h-6.5 rounded-[6px] text-[11px] font-semibold transition-colors tabular-nums',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--accent)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 실시간 인텔 피드 목록 (독립 스크롤) */}
      <div className="hud-scroll flex flex-1 flex-col gap-1.5 p-2.5">
        {/* 실시간 SSE 신규 수신 알림 스트립 */}
        {tab === 'all' && liveEvents.length > 0 && (
          <div className="mb-1 flex flex-col gap-1">
            {liveEvents.slice(0, 2).map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => ev.doc && onOpenPolicy && onOpenPolicy(ev.doc)}
                className="hud-incoming flex flex-col gap-0.5 rounded-[9px] border border-[var(--signal)]/55 bg-[var(--signal-soft)] px-2.5 py-2 text-left"
              >
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[var(--signal)]">
                  <span>● LIVE INCOMING · {ev.source_name}</span>
                  <span>NOW</span>
                </div>
                <div className="line-clamp-1 text-[12px] font-bold text-[var(--text-primary)]">
                  {ev.title}
                </div>
              </button>
            ))}
          </div>
        )}

        {visibleItems.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center text-[12px] text-[var(--text-muted)]">
            <p>현재 관제 조건에 맞는 정책 자료가 없습니다.</p>
          </div>
        ) : (
          visibleItems.map((doc) => {
            const isHigh = doc.impact_level === 'HIGH';
            const isGlobal = isGlobalRegion(doc.region) || (doc.lang && doc.lang !== 'ko');
            const isSaved = bookmarkSet.has(doc.id);
            const catColor = getCategoryColorVar(doc.category);

            return (
              <article
                key={doc.id}
                onClick={() => {
                  if (playCue) playCue('tick');
                  if (onOpenPolicy) onOpenPolicy(doc);
                }}
                className={cn(
                  'group relative cursor-pointer rounded-[10px] border px-2.5 py-2 transition-all',
                  'border-[var(--border-subtle)] bg-[var(--bg-surface)]/90',
                  'hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)]/75'
                )}
              >
                {/* 좌측 시그널 바 */}
                <span
                  aria-hidden="true"
                  className="absolute inset-y-2 left-0 w-[2.5px] rounded-r-full"
                  style={{
                    backgroundColor: isHigh
                      ? 'var(--status-alert)'
                      : isGlobal
                        ? 'var(--signal)'
                        : catColor,
                  }}
                />

                <div className="pl-1.5 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
                    <div className="flex items-center gap-1 min-w-0">
                      {isGlobal ? (
                        <Globe2 size={10.5} className="shrink-0 text-[var(--signal)]" />
                      ) : (
                        <Building2 size={10.5} className="shrink-0 text-[var(--accent)]" />
                      )}
                      <span className="truncate font-semibold text-[var(--text-secondary)]">
                        {doc.source_name}
                      </span>
                      {isHigh && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-[4px] bg-[var(--status-alert-soft)] px-1 py-[0.5px] font-mono text-[9px] font-bold text-[var(--status-alert)]">
                          <Sparkles size={8.5} />
                          HIGH
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      <span>{shortRelativeDate(doc.published_at)}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onToggleBookmark) onToggleBookmark(doc);
                        }}
                        aria-label={isSaved ? '저장 해제' : '자료 저장'}
                        className={cn(
                          'inline-flex h-5 w-5 items-center justify-center rounded-[5px] transition-colors',
                          isSaved
                            ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'text-[var(--text-dim)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        <Bookmark size={11.5} fill={isSaved ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <div className="line-clamp-2 text-[12.5px] font-semibold leading-[1.42] text-[var(--text-primary)] group-hover:text-[var(--accent)] text-balance-ko">
                    {doc.translated_title || doc.title}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: catColor }}
                      />
                      <span className="truncate">{getCategoryLabel(doc.category)}</span>
                      <span>·</span>
                      <span>{DOC_TYPE_LABEL[doc.doc_type || 'press'] || '보도'}</span>
                    </div>
                    {doc.attachment_url && (
                      <Paperclip size={10} className="shrink-0 text-[var(--accent)]" />
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* 하단 전체 피드 이동 버튼 */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-2">
        <button
          type="button"
          onClick={() => onOpenFullFeed && onOpenFullFeed()}
          className="flex w-full h-8 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[11.5px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
        >
          <span>전체 정책 피드 · FTS5 정밀 검색</span>
          <ArrowRight size={12.5} />
        </button>
      </div>
    </aside>
  );
}
