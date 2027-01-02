import React, { useMemo, useState } from 'react';
import { Flame, Sparkles, Radio, Pause, Play } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * 하단 30px 실시간 인텔리전스 티커 바.
 * - HIGH 주요 정책 속보, 최근 7일 급상승(Burst) 키워드, 실시간 SSE 수신 로그를 순환 표시
 * - 호버/포커스 시 자동 정지 + 전용 일시정지 버튼 제공 (WCAG 2.2.2)
 */
export default function LiveIntelTicker({
  documents = [],
  trends = null,
  liveEvents = [],
  motionPaused = false,
  onOpenPolicy,
  onSelectKeyword,
}) {
  const [tickerPaused, setTickerPaused] = useState(false);

  const items = useMemo(() => {
    const list = [];

    // 1. 실시간 SSE 수신 패킷 최우선
    liveEvents.slice(0, 4).forEach((ev) => {
      list.push({
        id: `live-${ev.id}`,
        kind: 'live',
        badge: 'LIVE IN',
        region: ev.region || ev.source_name,
        text: ev.title,
        doc: ev.doc,
      });
    });

    // 2. HIGH 주요 정책 속보
    const highDocs = (trends?.high_impact_docs?.length ? trends.high_impact_docs : documents.filter((d) => d.impact_level === 'HIGH')).slice(0, 6);
    highDocs.forEach((d) => {
      list.push({
        id: `high-${d.id}`,
        kind: 'high',
        badge: 'HIGH',
        region: d.source_name || d.region,
        text: d.translated_title || d.title,
        docId: d.id,
        doc: d,
      });
    });

    // 3. 급상승 Burst 키워드
    (trends?.burst_keywords || []).slice(0, 5).forEach((b) => {
      const pct = b.momentum === 'new' ? 'NEW' : `${b.wow_pct > 0 ? '+' : ''}${Math.round(b.wow_pct)}%`;
      list.push({
        id: `burst-${b.keyword}`,
        kind: 'burst',
        badge: `BURST ${pct}`,
        region: `7일 ${b.recent_7d}건`,
        text: `#${b.keyword} 의제 급상승 감지`,
        keyword: b.keyword,
      });
    });

    // 폴백: 최신 문서
    if (list.length < 4) {
      documents.slice(0, 6).forEach((d) => {
        list.push({
          id: `doc-${d.id}`,
          kind: 'normal',
          badge: d.region || '정책',
          region: d.source_name,
          text: d.translated_title || d.title,
          docId: d.id,
          doc: d,
        });
      });
    }

    return list;
  }, [documents, trends, liveEvents]);

  if (items.length === 0) return null;

  const effectivePaused = motionPaused || tickerPaused;

  const renderItem = (item, dupIdx) => (
    <button
      key={`${item.id}-${dupIdx}`}
      type="button"
      onClick={() => {
        if (item.keyword && onSelectKeyword) onSelectKeyword(item.keyword);
        else if (item.doc && onOpenPolicy) onOpenPolicy(item.doc, item.docId);
      }}
      className="inline-flex shrink-0 items-center gap-2 px-4 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:text-[var(--accent)]"
    >
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-[4px] px-1.5 py-[1px] font-mono text-[9.5px] font-bold tracking-[0.04em]',
          item.kind === 'high'
            ? 'bg-[var(--status-alert-soft)] text-[var(--status-alert)]'
            : item.kind === 'burst'
              ? 'bg-[var(--status-warm-soft)] text-[var(--status-warm)]'
              : item.kind === 'live'
                ? 'bg-[var(--signal-soft)] text-[var(--signal)]'
                : 'bg-[var(--accent-soft)] text-[var(--accent)]'
        )}
      >
        {item.kind === 'high' && <Sparkles size={9.5} />}
        {item.kind === 'burst' && <Flame size={9.5} />}
        {item.kind === 'live' && <Radio size={9.5} />}
        <span>{item.badge}</span>
      </span>
      <span className="font-semibold text-[var(--text-primary)]">{item.region}</span>
      <span className="max-w-[340px] truncate">{item.text}</span>
      <span className="ml-2 text-[var(--border-strong)]" aria-hidden="true">
        /
      </span>
    </button>
  );

  return (
    <aside
      aria-label="실시간 교육정책 속보 티커"
      className={cn(
        'intel-ticker hidden md:flex fixed inset-x-0 bottom-0 z-[95] h-[var(--ticker-height)] items-center',
        'border-t border-[var(--border-default)] bg-[var(--bg-hud)] backdrop-blur-xl'
      )}
    >
      <div className="flex shrink-0 items-center gap-1.5 border-r border-[var(--border-default)] bg-[var(--accent-soft)]/70 px-3 h-full">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />
        <span className="font-mono text-[10px] font-bold tracking-[0.08em] text-[var(--accent)]">
          INTEL WIRE
        </span>
      </div>

      <div className="hud-ticker-viewport flex-1 h-full flex items-center">
        <div
          className="hud-ticker-track items-center"
          data-paused={effectivePaused ? 'true' : 'false'}
        >
          {items.map((it) => renderItem(it, 0))}
          {!effectivePaused && items.map((it) => renderItem(it, 1))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setTickerPaused((v) => !v)}
        aria-label={tickerPaused ? '티커 스크롤 재개' : '티커 스크롤 일시정지'}
        className="flex h-full shrink-0 items-center gap-1 border-l border-[var(--border-default)] px-2.5 font-mono text-[10px] font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        {tickerPaused ? <Play size={10.5} /> : <Pause size={10.5} />}
        <span>{tickerPaused ? 'PLAY' : 'HOLD'}</span>
      </button>
    </aside>
  );
}
