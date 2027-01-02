import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Sparkles, Radio, Pause, Play, Clock } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * 하단 32px 라이브 텔레메트리 티커 & 시스템 시계 바
 * - 최신 HIGH 정책 · 급상승 의제 · 수집 상태를 부드럽게 자동 순환
 * - WCAG 2.2.2 준수: 명시적 일시정지/재생 토글 제공 (aria-pressed 미사용)
 */
export default function LiveTicker({
  trends = null,
  isCollecting = false,
  liveProgress = { scanned: 0, total: 42, added: 0 },
  calmMode = false,
  onToggleCalm,
  autoDirectorProgress = 0,
  autoDirectorActive = false,
  onSelectKeyword,
  onOpenPolicyById,
  onOpenCommand,
}) {
  const [tickIdx, setTickIdx] = useState(0);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('ko-KR', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  const items = useMemo(() => {
    const arr = [];
    if (isCollecting) {
      arr.push({
        id: 'live-scan',
        kind: 'scan',
        tag: 'SCAN',
        text: `42개 채널 실시간 스캔 중 (${liveProgress.scanned}/${liveProgress.total} · +${liveProgress.added}건)`,
      });
    }
    (trends?.burst_keywords || []).slice(0, 4).forEach((b) => {
      arr.push({
        id: `burst-${b.keyword}`,
        kind: 'burst',
        tag: b.momentum === 'new' ? 'NEW' : `+${Math.round(b.wow_pct || 0)}%`,
        text: `#${b.keyword} · 최근 7일 ${b.recent_7d}건 급상승`,
        keyword: b.keyword,
      });
    });
    (trends?.high_impact_docs || []).slice(0, 5).forEach((d) => {
      arr.push({
        id: `high-${d.id}`,
        kind: 'high',
        tag: 'HIGH',
        text: `[${d.source_name}] ${d.title}`,
        docId: d.id,
      });
    });
    if (arr.length === 0) {
      arr.push({
        id: 'standby',
        kind: 'scan',
        tag: 'READY',
        text: 'K-EPASS 42개 국내외 교육정책 채널 상시 감시 대기 중',
      });
    }
    return arr;
  }, [trends, isCollecting, liveProgress]);

  useEffect(() => {
    if (calmMode || items.length <= 1) return undefined;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setTickIdx((prev) => (prev + 1) % items.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, [calmMode, items.length]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setClock(
        new Date().toLocaleTimeString('ko-KR', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const current = items[tickIdx % items.length] || items[0];

  const handleItemClick = () => {
    if (!current) return;
    if (current.docId && onOpenPolicyById) onOpenPolicyById(current.docId);
    else if (current.keyword && onSelectKeyword) onSelectKeyword(current.keyword);
  };

  return (
    <footer
      aria-label="실시간 텔레메트리 티커"
      className="hud-ticker relative hidden md:flex h-[var(--ticker-height)] shrink-0 items-center justify-between gap-3 border-t border-[var(--border-default)] bg-[var(--bg-void)]/95 px-3 select-none"
    >
      {/* 상단 Auto-Director 진행 헤어라인 */}
      {autoDirectorActive && !calmMode && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-[var(--border-subtle)]"
        >
          <span
            className="block h-full bg-[var(--accent)] transition-[width] duration-200 ease-linear"
            style={{ width: `${Math.min(100, Math.max(0, autoDirectorProgress * 100))}%` }}
          />
        </span>
      )}

      {/* 좌측: LIVE 상태 + 순환 티커 항목 */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.08em] text-[var(--signal)]">
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              isCollecting ? 'bg-[var(--accent)] hud-breathe' : 'bg-[var(--signal)] hud-breathe'
            )}
          />
          <span>{isCollecting ? 'SYNC' : 'LIVE'}</span>
        </span>

        <span className="h-3 w-px bg-[var(--border-default)] shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={handleItemClick}
          className="group flex min-w-0 flex-1 items-center gap-2 text-left transition-opacity hover:opacity-100"
        >
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-[4px] px-1.5 py-0.5 font-mono text-[9.5px] font-bold',
              current.kind === 'high'
                ? 'bg-[var(--status-alert-soft)] text-[var(--status-alert)]'
                : current.kind === 'burst'
                  ? 'bg-[var(--status-warm-soft)] text-[var(--status-warm)]'
                  : 'bg-[var(--accent-soft)] text-[var(--accent)]'
            )}
          >
            {current.kind === 'high' ? (
              <Sparkles size={9.5} />
            ) : current.kind === 'burst' ? (
              <Flame size={9.5} />
            ) : (
              <Radio size={9.5} />
            )}
            <span>{current.tag}</span>
          </span>
          <span className="truncate text-[11.5px] font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
            {current.text}
          </span>
        </button>
      </div>

      {/* 우측: 모션 일시정지/재생 + KST 디지털 시계 + ⌘K */}
      <div className="flex shrink-0 items-center gap-2.5 text-[10.5px] text-[var(--text-muted)]">
        {onToggleCalm && (
          <button
            type="button"
            onClick={onToggleCalm}
            aria-label={calmMode ? '라이브 모션 재생' : '라이브 모션 일시정지'}
            title={calmMode ? '라이브 모션·자동 순환 재생' : '라이브 모션·자동 순환 일시정지 (Calm)'}
            className="inline-flex h-5.5 items-center gap-1 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 font-mono text-[9.5px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {calmMode ? <Play size={9.5} /> : <Pause size={9.5} />}
            <span>{calmMode ? 'PAUSED' : 'AUTO'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCommand}
          className="hidden lg:inline-flex items-center gap-1 font-mono text-[10px] text-[var(--text-dim)] hover:text-[var(--text-primary)]"
        >
          <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1 py-0.2">
            ⌘K
          </kbd>
          <span>CMD</span>
        </button>

        <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
          <Clock size={10.5} className="text-[var(--accent)]" />
          <span>{clock}</span>
        </span>
      </div>
    </footer>
  );
}
