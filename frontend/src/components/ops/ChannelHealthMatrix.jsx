import React, { useMemo, useState } from 'react';
import { Radio, CheckCircle2, AlertTriangle, AlertCircle, SlidersHorizontal } from 'lucide-react';
import { ALL_42_CHANNELS } from '../../data/geo/geoRegistry';
import { DOC_TYPE_LABEL } from '../../constants/categories';
import { cn } from '../../lib/cn';

/**
 * 42개 수집 채널 7x6 전술 LED 헬스 매트릭스.
 * - 호버 시 지도 위 해당 기관 좌표로 레이저 핑 발사 + 응답지연/상태/건수 HUD 표시
 * - 색상 단독 의존을 피하기 위해 상태 텍스트·아이콘을 하단 텔레메트리 바에 동시 표기 (WCAG 1.4.1)
 */
export default function ChannelHealthMatrix({
  channelHealth = null,
  documents = [],
  scanningSource = null,
  onHoverChannel,
  onSelectChannel,
  onOpenCollect,
}) {
  const [hoveredCh, setHoveredCh] = useState(null);

  const enrichedChannels = useMemo(() => {
    const healthMap = new Map();
    (channelHealth?.channels || []).forEach((h) => {
      healthMap.set(h.source_name, h);
    });
    const docCounts = new Map();
    documents.forEach((d) => {
      if (d.source_name) {
        docCounts.set(d.source_name, (docCounts.get(d.source_name) || 0) + 1);
      }
    });

    return ALL_42_CHANNELS.map((ch) => {
      const h = healthMap.get(ch.source_name);
      const count = docCounts.get(ch.source_name) || 0;
      const isScanning = Boolean(scanningSource && scanningSource === ch.source_name);
      const level = isScanning
        ? 'scanning'
        : h?.health_level || (count > 0 ? 'healthy' : 'idle');
      return {
        ...ch,
        count,
        level,
        latencyMs: h?.last_latency_ms || 0,
        successRate: h?.success_rate ?? (count > 0 ? 100 : null),
        lastError: h?.last_error || null,
      };
    });
  }, [channelHealth, documents, scanningSource]);

  const summary = useMemo(() => {
    let ok = 0;
    let warn = 0;
    let err = 0;
    enrichedChannels.forEach((c) => {
      if (c.level === 'error') err += 1;
      else if (c.level === 'warning') warn += 1;
      else ok += 1;
    });
    return { ok, warn, err };
  }, [enrichedChannels]);

  return (
    <div className="flex flex-col gap-2 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <Radio size={12} className="text-[var(--signal)]" />
          <span className="hud-eyebrow text-[var(--text-secondary)]">42CH SENSOR MATRIX</span>
        </div>
        <button
          type="button"
          onClick={onOpenCollect}
          className="inline-flex items-center gap-1 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
        >
          <SlidersHorizontal size={9.5} />
          <span>제어</span>
        </button>
      </div>

      {/* 7x6 LED 그리드 */}
      <div
        className="grid grid-cols-7 gap-1"
        onMouseLeave={() => {
          setHoveredCh(null);
          if (onHoverChannel) onHoverChannel(null);
        }}
      >
        {enrichedChannels.map((ch) => {
          const isHovered = hoveredCh?.source_name === ch.source_name;
          return (
            <button
              key={ch.source_name}
              type="button"
              onMouseEnter={() => {
                setHoveredCh(ch);
                if (onHoverChannel) onHoverChannel(ch);
              }}
              onFocus={() => {
                setHoveredCh(ch);
                if (onHoverChannel) onHoverChannel(ch);
              }}
              onClick={() => onSelectChannel && onSelectChannel(ch)}
              title={`${ch.source_name} (${ch.region}) · ${ch.count}건`}
              aria-label={`${ch.source_name} · ${ch.count}건 · 상태 ${ch.level}`}
              className={cn(
                'relative flex h-5 items-center justify-center rounded-[4px] border font-mono text-[8.5px] font-bold transition-all',
                ch.level === 'scanning'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--text-inverse)] scale-110 z-10'
                  : ch.level === 'error'
                    ? 'border-[var(--status-alert)]/60 bg-[var(--status-alert-soft)] text-[var(--status-alert)]'
                    : ch.level === 'warning'
                      ? 'border-[var(--status-warm)]/60 bg-[var(--status-warm-soft)] text-[var(--status-warm)]'
                      : ch.level === 'healthy'
                        ? 'border-[var(--signal)]/40 bg-[var(--signal-soft)] text-[var(--signal)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-dim)]',
                isHovered && 'ring-2 ring-[var(--accent)] scale-110 z-10'
              )}
            >
              {ch.short.slice(0, 2)}
            </button>
          );
        })}
      </div>

      {/* 하단 실시간 센서 리드아웃 바 */}
      <div className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[10.5px]">
        {hoveredCh ? (
          <>
            <div className="flex items-center gap-1.5 min-w-0">
              {hoveredCh.level === 'error' ? (
                <AlertCircle size={11} className="shrink-0 text-[var(--status-alert)]" />
              ) : hoveredCh.level === 'warning' ? (
                <AlertTriangle size={11} className="shrink-0 text-[var(--status-warm)]" />
              ) : (
                <CheckCircle2 size={11} className="shrink-0 text-[var(--signal)]" />
              )}
              <span className="truncate font-semibold text-[var(--text-primary)]">
                {hoveredCh.source_name}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
              {DOC_TYPE_LABEL[hoveredCh.doc_type] || hoveredCh.doc_type} ·{' '}
              <strong className="text-[var(--accent)]">{hoveredCh.count}건</strong>
              {hoveredCh.latencyMs > 0 ? ` · ${hoveredCh.latencyMs}ms` : ''}
            </span>
          </>
        ) : (
          <>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              센서 호버 시 지도 레이저 핑
            </span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
              <span className="text-[var(--signal)] font-bold">OK {summary.ok}</span>
              {summary.warn > 0 && (
                <span className="ml-1.5 text-[var(--status-warm)] font-bold">W {summary.warn}</span>
              )}
              {summary.err > 0 && (
                <span className="ml-1.5 text-[var(--status-alert)] font-bold">E {summary.err}</span>
              )}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
