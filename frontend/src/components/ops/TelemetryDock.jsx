import React, { useMemo, useState } from 'react';
import {
  Layers,
  Sparkles,
  Globe2,
  Network,
  Flame,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronUp,
  Activity,
} from 'lucide-react';
import ChannelHealthMatrix from './ChannelHealthMatrix';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';
import { getCategoryLabel, getCategoryColorVar } from '../../constants/categories';
import { cn } from '../../lib/cn';

/**
 * 좌측 상황실 텔레메트리 독 (304px ↔ 44px 접이식).
 * - 스프링 롤링 KPI 4종, 12대 분야 크로스필터 차트, 급상승 Burst 스파크라인, 42채널 LED 매트릭스
 */
export default function TelemetryDock({
  collapsed = false,
  onToggleCollapse,
  motionPaused = false,
  documents = [],
  trends = null,
  stats = null,
  channelHealth = null,
  scanningSource = null,
  selectedCategory = '전체',
  onSelectCategory,
  selectedImpactLevel = '전체',
  onToggleHighImpact,
  onSwitchMapMode,
  onOpenAnalyticsGraph,
  onHoverBurstKeyword,
  onSelectBurstKeyword,
  onHoverChannel,
  onSelectChannel,
  onOpenCollect,
  playCue,
}) {
  const [showAllCats, setShowAllCats] = useState(false);

  const metrics = useMemo(() => {
    const total = trends?.total_docs ?? documents.length;
    const kr = trends?.korean_count ?? documents.filter((d) => d.lang === 'ko').length;
    const gl = trends?.global_count ?? Math.max(0, total - kr);
    const high =
      trends?.high_impact_count ?? documents.filter((d) => d.impact_level === 'HIGH').length;
    const nodesCount = trends?.network?.nodes?.length ?? 0;
    const edgesCount = trends?.network?.edges?.length ?? 0;
    const krPct = total > 0 ? Math.round((kr / total) * 100) : 78;
    const highPct = total > 0 ? Math.round((high / total) * 100) : 0;
    return { total, kr, gl, high, nodesCount, edgesCount, krPct, highPct };
  }, [trends, documents]);

  const animTotal = useAnimatedNumber(metrics.total, { disabled: motionPaused });
  const animHigh = useAnimatedNumber(metrics.high, { disabled: motionPaused });
  const animKr = useAnimatedNumber(metrics.kr, { disabled: motionPaused });
  const animGl = useAnimatedNumber(metrics.gl, { disabled: motionPaused });
  const animNodes = useAnimatedNumber(metrics.nodesCount, { disabled: motionPaused });

  const categoryRows = useMemo(() => {
    if (Array.isArray(trends?.category_distribution) && trends.category_distribution.length > 0) {
      return trends.category_distribution;
    }
    const counts = stats?.categories || {};
    const total = Object.values(counts).reduce((s, v) => s + v, 0) || 1;
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count, share: Math.round((count / total) * 100) }))
      .sort((a, b) => b.count - a.count);
  }, [trends, stats]);

  const visibleCats = showAllCats ? categoryRows : categoryRows.slice(0, 6);
  const burstKeywords = (trends?.burst_keywords || []).slice(0, 5);

  // 접힌 44px 레일 상태 (데스크톱)
  if (collapsed) {
    return (
      <aside
        aria-label="좌측 텔레메트리 독 (접힘)"
        className="ops-dock hud-panel hidden xl:flex flex-col items-center justify-between rounded-[14px] py-3"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="텔레메트리 패널 펼치기"
          title="텔레메트리 펼치기 ([)"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent)] hover:border-[var(--accent)]"
        >
          <PanelLeftOpen size={15} />
        </button>

        <div className="flex flex-col items-center gap-3 font-mono text-[10px] font-bold text-[var(--text-muted)] tabular-nums">
          <span className="writing-vertical-rl tracking-[0.14em] text-[var(--accent)]">
            TELEMETRY
          </span>
          <span className="rounded-[5px] bg-[var(--accent-soft)] px-1 py-0.5 text-[var(--accent)]">
            {metrics.total}
          </span>
          <span className="rounded-[5px] bg-[var(--status-alert-soft)] px-1 py-0.5 text-[var(--status-alert)]">
            H{metrics.high}
          </span>
        </div>

        <Activity size={14} className="text-[var(--signal)]" />
      </aside>
    );
  }

  return (
    <aside
      aria-label="상황실 텔레메트리 계기판"
      className="ops-dock hud-panel hud-corners flex flex-col overflow-hidden rounded-[14px]"
    >
      {/* 독 헤더 */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Activity size={13.5} className="text-[var(--accent)]" />
          <span className="hud-eyebrow text-[var(--text-primary)]">TELEMETRY HUD</span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="좌측 텔레메트리 접기"
          title="패널 접기 ([)"
          className="hidden xl:inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <PanelLeftClose size={14} />
        </button>
      </div>

      {/* 독립 스크롤 바디 */}
      <div className="hud-scroll flex flex-1 flex-col gap-3 p-3">
        {/* 1. 스프링 오도미터 KPI 2x2 매트릭스 */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-2.5">
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--text-muted)]">
              <span>관제 정책</span>
              <Layers size={12} className="text-[var(--accent)]" />
            </div>
            <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-[20px] font-extrabold tracking-[-0.03em] text-[var(--text-primary)]">
                {animTotal.toLocaleString()}
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)]">건</span>
            </div>
            <div className="mt-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
              {categoryRows.length}대 영역 활성
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (playCue) playCue('tick');
              onToggleHighImpact();
            }}
            className={cn(
              'rounded-[10px] border p-2.5 text-left transition-colors',
              selectedImpactLevel === 'HIGH'
                ? 'border-[var(--status-alert)] bg-[var(--status-alert-soft)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 hover:border-[var(--status-alert)]/50'
            )}
          >
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--text-muted)]">
              <span>HIGH 경보</span>
              <Sparkles size={12} className="text-[var(--status-alert)]" />
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-[20px] font-extrabold tracking-[-0.03em] text-[var(--status-alert)]">
                {animHigh}
              </span>
              <span className="text-[10px] font-bold text-[var(--status-alert)]">
                {metrics.highPct}%
              </span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full bg-[var(--status-alert)] transition-[width] duration-300"
                style={{ width: `${Math.min(100, Math.max(6, metrics.highPct * 3))}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (playCue) playCue('switch');
              if (onSwitchMapMode) onSwitchMapMode();
            }}
            className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-2.5 text-left transition-colors hover:border-[var(--accent-border)]"
          >
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--text-muted)]">
              <span>국내 / 해외</span>
              <Globe2 size={12} className="text-[var(--signal)]" />
            </div>
            <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-[16px] font-extrabold text-[var(--accent)]">{animKr}</span>
              <span className="text-[11px] text-[var(--text-muted)]">/ {animGl}</span>
            </div>
            <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full bg-[var(--accent)] transition-[width] duration-300"
                style={{ width: `${metrics.krPct}%` }}
              />
              <div
                className="h-full bg-[var(--signal)] transition-[width] duration-300"
                style={{ width: `${100 - metrics.krPct}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (playCue) playCue('switch');
              onOpenAnalyticsGraph();
            }}
            className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-2.5 text-left transition-colors hover:border-[var(--accent-border)]"
          >
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-[var(--text-muted)]">
              <span>지식 연결망</span>
              <Network size={12} className="text-[var(--hud-cyan)]" />
            </div>
            <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-[18px] font-extrabold text-[var(--text-primary)]">
                {animNodes}
              </span>
              <span className="text-[10px] text-[var(--text-muted)]">노드</span>
            </div>
            <div className="mt-0.5 font-mono text-[9.5px] text-[var(--accent)]">
              {metrics.edgesCount} 연결 · 열기 →
            </div>
          </button>
        </div>

        {/* 2. 12대 정책 영역 크로스필터 차트 */}
        <div className="flex flex-col gap-2 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-2.5">
          <div className="flex items-center justify-between">
            <span className="hud-eyebrow text-[var(--text-secondary)]">DOMAIN SPECTRUM</span>
            {selectedCategory !== '전체' ? (
              <button
                type="button"
                onClick={() => onSelectCategory('전체')}
                className="font-mono text-[10px] font-bold text-[var(--accent)] hover:underline"
              >
                필터 해제
              </button>
            ) : (
              categoryRows.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllCats((v) => !v)}
                  className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <span>{showAllCats ? '접기' : '12개'}</span>
                  {showAllCats ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                </button>
              )
            )}
          </div>

          <div className="flex flex-col gap-1">
            {visibleCats.map((item) => {
              const active = selectedCategory === item.name;
              const col = getCategoryColorVar(item.name);
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    if (playCue) playCue('tick');
                    onSelectCategory(active ? '전체' : item.name);
                  }}
                  className={cn(
                    'group flex flex-col gap-1 rounded-[7px] px-2 py-1.5 text-left transition-colors',
                    active
                      ? 'bg-[var(--accent-soft)] border border-[var(--accent-border)]'
                      : 'border border-transparent hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] truncate">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: col }}
                      />
                      <span className="truncate">{getCategoryLabel(item.name)}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--text-muted)]">
                      <strong className="text-[var(--text-primary)]">{item.count}</strong> · {item.share}%
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${Math.max(4, item.share)}%`,
                        backgroundColor: col,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. 급상승 의제 (Burst Momentum + 호버 시 지도 동시 점등) */}
        {burstKeywords.length > 0 && (
          <div className="flex flex-col gap-2 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Flame size={12} className="text-[var(--status-warm)]" />
                <span className="hud-eyebrow text-[var(--text-secondary)]">BURST RADAR (7D)</span>
              </div>
              <span className="font-mono text-[9.5px] text-[var(--text-muted)]">호버: 지도 점등</span>
            </div>

            <div
              className="flex flex-col gap-1.5"
              onMouseLeave={() => onHoverBurstKeyword && onHoverBurstKeyword(null)}
            >
              {burstKeywords.map((b) => {
                const pts =
                  Array.isArray(b.sparkline) && b.sparkline.length > 1 ? b.sparkline : [0, 1, 2];
                const maxP = Math.max(...pts, 1);
                const poly = pts
                  .map((v, i) => `${(i / (pts.length - 1)) * 54},${16 - (v / maxP) * 13}`)
                  .join(' ');
                const badgeText =
                  b.momentum === 'new'
                    ? 'NEW'
                    : `${b.wow_pct > 0 ? '+' : ''}${Math.round(b.wow_pct)}%`;

                return (
                  <button
                    key={b.keyword}
                    type="button"
                    onMouseEnter={() => onHoverBurstKeyword && onHoverBurstKeyword(b.keyword)}
                    onFocus={() => onHoverBurstKeyword && onHoverBurstKeyword(b.keyword)}
                    onClick={() => {
                      if (playCue) playCue('lock');
                      if (onSelectBurstKeyword) onSelectBurstKeyword(b.keyword);
                    }}
                    className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left transition-colors hover:border-[var(--status-warm)]/60 hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[12px] font-bold text-[var(--text-primary)]">
                          #{b.keyword}
                        </span>
                        <span className="shrink-0 rounded-[4px] bg-[var(--status-warm-soft)] px-1 py-[0.5px] font-mono text-[9.5px] font-bold text-[var(--status-warm)] tabular-nums">
                          {badgeText}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                        7일 {b.recent_7d}건 · 누적 {b.count}건
                      </div>
                    </div>
                    <svg width="56" height="18" viewBox="0 0 56 18" className="shrink-0 overflow-visible">
                      <polyline
                        fill="none"
                        stroke="var(--status-warm)"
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
          </div>
        )}

        {/* 4. 42개 채널 LED 센서 매트릭스 */}
        <ChannelHealthMatrix
          channelHealth={channelHealth}
          documents={documents}
          scanningSource={scanningSource}
          onHoverChannel={onHoverChannel}
          onSelectChannel={onSelectChannel}
          onOpenCollect={onOpenCollect}
        />
      </div>
    </aside>
  );
}
