import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Landmark,
  BookOpen,
  Newspaper,
  Scale,
  Globe2,
  Clock,
  FileSearch,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect } from '../ui/Select';
import { AppSwitch } from '../ui/Controls';
import OrbitalRing from '../hud/OrbitalRing';
import ChannelLedStrip from '../hud/ChannelLedStrip';
import { IS_STATIC_MODE, apiFetch } from '../../api/client';
import { cn } from '../../lib/cn';

const SOURCE_GROUPS = [
  { id: 'press', label: '보도', full: '공식 보도자료 (28)', icon: Landmark },
  { id: 'research', label: '연구', full: '국책연구기관 (4)', icon: BookOpen },
  { id: 'media', label: '언론', full: '교육 전문언론 (4)', icon: Newspaper },
  { id: 'legislation', label: '입법', full: '정책·입법 (3)', icon: Scale },
  { id: 'academic', label: '학술', full: '해외·학술 (3)', icon: Globe2 },
];

const INTERVAL_OPTIONS = [
  { value: '10', label: '10분' },
  { value: '20', label: '20분' },
  { value: '30', label: '30분' },
  { value: '60', label: '1시간' },
];

function formatTime(iso) {
  if (!iso) return '-';
  try {
    const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`);
    return d.toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/**
 * 42-Channel Mission Control Pipeline Overlay (수집 제어 센터)
 * - 대형 회전 오비탈 스캐너 + 42개 채널 LED 헬스 매트릭스 + 5대 채널군 아이콘 토글
 */
export default function CollectModal({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  onCollectNow,
  onEnrichAttachments,
  onEnrichFulltext,
  isCollecting,
  liveProgress,
  stats,
  channelHealth: externalHealth = null,
}) {
  const [draftOverride, setDraftOverride] = useState(null);
  const [history, setHistory] = useState([]);
  const [localHealth, setLocalHealth] = useState(null);
  const [enriching, setEnriching] = useState(false);
  const [enrichingFulltext, setEnrichingFulltext] = useState(false);
  const [saving, setSaving] = useState(false);

  const channelHealth = localHealth || externalHealth;
  const enabled = draftOverride?.enabled ?? (config ? Boolean(config.enabled) : true);
  const intervalMinutes = draftOverride?.intervalMinutes ?? (Number(config?.interval_minutes) || 20);
  const enabledGroups =
    draftOverride?.enabledGroups ??
    (Array.isArray(config?.enabled_groups) && config.enabled_groups.length > 0
      ? config.enabled_groups
      : ['press', 'research', 'media', 'legislation', 'academic']);

  const setEnabled = (next) => setDraftOverride((prev) => ({ ...(prev || {}), enabled: next }));
  const setIntervalMinutes = (next) =>
    setDraftOverride((prev) => ({ ...(prev || {}), intervalMinutes: next }));
  const setEnabledGroups = (updater) =>
    setDraftOverride((prev) => {
      const curr =
        prev?.enabledGroups ??
        (Array.isArray(config?.enabled_groups) && config.enabled_groups.length > 0
          ? config.enabled_groups
          : ['press', 'research', 'media', 'legislation', 'academic']);
      return {
        ...(prev || {}),
        enabledGroups: typeof updater === 'function' ? updater(curr) : updater,
      };
    });

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    apiFetch('/api/autosave/history?limit=4')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (active && Array.isArray(data)) setHistory(data);
      })
      .catch(() => {});
    apiFetch('/api/channels/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setLocalHealth(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, isCollecting]);

  const handleEnrich = async () => {
    if (!onEnrichAttachments || enriching) return;
    setEnriching(true);
    try {
      await onEnrichAttachments();
    } finally {
      setEnriching(false);
    }
  };

  const handleEnrichFulltext = async () => {
    if (!onEnrichFulltext || enrichingFulltext) return;
    setEnrichingFulltext(true);
    try {
      await onEnrichFulltext();
    } finally {
      setEnrichingFulltext(false);
    }
  };

  const handleClose = () => {
    setDraftOverride(null);
    onClose();
  };

  const toggleGroup = (groupId) => {
    setEnabledGroups((prev) => {
      if (prev.includes(groupId)) {
        if (prev.length === 1) return prev;
        return prev.filter((g) => g !== groupId);
      }
      return [...prev, groupId];
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveConfig({
        enabled,
        interval_minutes: intervalMinutes,
        enabled_groups: enabledGroups,
      });
      setDraftOverride(null);
    } finally {
      setSaving(false);
    }
  };

  const docTypeCounts = stats?.doc_types || {};
  const scanned = liveProgress?.scanned || 0;
  const total = liveProgress?.total || 42;
  const added = liveProgress?.added || 0;
  const ratio = isCollecting && total > 0 ? scanned / total : null;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      maxWidthClass="max-w-[580px]"
      ariaLabel="42개 채널 수집 관제 센터"
    >
      {/* 헤더 */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-void)]/70 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[var(--signal)] hud-breathe" />
          <span className="hud-mono-label text-[var(--accent)]">42-CHANNEL TELEMETRY CONSOLE</span>
        </div>
        <Button variant="ghost" size="iconXs" onClick={handleClose} aria-label="닫기">
          <X size={15} />
        </Button>
      </div>

      {/* 본문 */}
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4">
        {/* 1. 오비탈 스캐너 코어 + 원클릭 스캔 */}
        <div className="hud-grid-bg flex flex-col sm:flex-row items-center justify-between gap-4 rounded-[12px] border border-[var(--border-default)] p-4">
          <div className="flex items-center gap-4">
            <OrbitalRing
              size={84}
              active={isCollecting}
              progress={ratio}
              label={isCollecting ? `${scanned}/${total}` : '42CH'}
              sublabel={isCollecting ? `+${added}` : IS_STATIC_MODE ? 'AUTO 30M' : enabled ? `AUTO ${intervalMinutes}M` : 'MANUAL'}
            />
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-bold text-[var(--text-primary)]">
                  {isCollecting
                    ? '실시간 채널 스캔 중'
                    : IS_STATIC_MODE
                      ? 'GitHub Actions 자동 스냅샷'
                      : enabled
                        ? '자동 동기화 활성'
                        : '수동 수집 대기'}
                </span>
                <Badge variant={isCollecting ? 'accent' : 'ok'} size="xs" className="font-mono">
                  {isCollecting ? 'LIVE' : 'OK'}
                </Badge>
              </div>
              <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {IS_STATIC_MODE
                  ? `SNAPSHOT ${formatTime(config?.generated_at)}`
                  : config?.last_run?.finished_at
                    ? `LAST ${formatTime(config.last_run.finished_at)} (+${config.last_run.added_count})`
                    : `NEXT ${formatTime(config?.next_run_at)}`}
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-[var(--text-dim)]">
                <span>FULL {stats?.fulltext_count ?? 0}</span>
                <span>·</span>
                <span>PARSED {stats?.parsed_attachments_count ?? 0}</span>
                <span>·</span>
                <span>FTS5 {stats?.fts5_enabled ? 'ON' : 'STD'}</span>
              </div>
            </div>
          </div>

          {!IS_STATIC_MODE && (
            <div className="flex sm:flex-col gap-1.5 shrink-0">
              <Button variant="primary" size="sm" onClick={onCollectNow} disabled={isCollecting}>
                <RefreshCw size={13} className={isCollecting ? 'icon-spin' : undefined} />
                <span>{isCollecting ? '스캔 중' : '즉시 스캔'}</span>
              </Button>
              {onEnrichFulltext && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={handleEnrichFulltext}
                  disabled={enrichingFulltext || enriching || isCollecting}
                >
                  <FileSearch size={12} className={enrichingFulltext ? 'icon-spin' : undefined} />
                  <span>{enrichingFulltext ? '보강 중' : '원문·첨부 보강'}</span>
                </Button>
              )}
              {onEnrichAttachments && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={handleEnrich}
                  disabled={enriching || enrichingFulltext || isCollecting}
                >
                  <FileSearch size={12} className={enriching ? 'icon-spin' : undefined} />
                  <span>{enriching ? '파싱 중' : '첨부만 추출'}</span>
                </Button>
              )}
            </div>
          )}
        </div>

        {/* 2. 42개 채널 실시간 LED 헬스 매트릭스 (항상 시각화!) */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="hud-mono-label text-[var(--text-muted)]">CHANNEL HEALTH MATRIX</span>
            {(channelHealth?.monitored_count || 0) > 0 ||
            (channelHealth?.healthy_count || 0) > 0 ||
            (channelHealth?.warning_count || 0) > 0 ||
            (channelHealth?.error_count || 0) > 0 ? (
              <div className="flex items-center gap-1.5 font-mono text-[10px]">
                <span className="text-[var(--signal)]">OK {channelHealth?.healthy_count ?? 0}</span>
                <span className="text-[var(--status-warm)]">WARN {channelHealth?.warning_count ?? 0}</span>
                <span className="text-[var(--status-alert)]">ERR {channelHealth?.error_count ?? 0}</span>
              </div>
            ) : (
              <span className="font-mono text-[10px] text-[var(--text-muted)]">STANDBY 42</span>
            )}
          </div>
          <ChannelLedStrip
            variant="grid"
            channelHealth={channelHealth}
            isCollecting={isCollecting}
            scannedSources={scanned}
          />
        </div>

        {/* 3. 5대 데이터군 아이콘 토글 바 */}
        <div className="flex flex-col gap-1.5">
          <span className="hud-mono-label text-[var(--text-muted)]">
            ACTIVE GROUPS ({enabledGroups.length}/5)
          </span>
          <div className="grid grid-cols-5 gap-1.5">
            {SOURCE_GROUPS.map((grp) => {
              const Icon = grp.icon;
              const checked = enabledGroups.includes(grp.id);
              const count = docTypeCounts[grp.id] || 0;
              return (
                <button
                  key={grp.id}
                  type="button"
                  title={grp.full}
                  onClick={() => toggleGroup(grp.id)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-[9px] border py-2 px-1 transition-colors',
                    checked
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-dim)] opacity-65 hover:opacity-100'
                  )}
                >
                  <Icon size={15} />
                  <span className="text-[11px] font-semibold">{grp.label}</span>
                  <span className="font-mono text-[9.5px] opacity-75 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. 자동 수집 스위치 & 간격 (로컬 모드) */}
        {!IS_STATIC_MODE && (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">자동 동기화</span>
              <AppSwitch
                checked={enabled}
                onCheckedChange={setEnabled}
                ariaLabel="자동 수집 전환"
                size="sm"
              />
            </div>
            <div className="flex items-center justify-between rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">주기</span>
              <AppSelect
                value={String(intervalMinutes)}
                onValueChange={(v) => setIntervalMinutes(Number(v))}
                options={INTERVAL_OPTIONS}
                ariaLabel="수집 간격"
                icon={Clock}
                className="min-w-[96px] h-7.5"
              />
            </div>
          </div>
        )}

        {/* 5. 최근 실행 로그 (초압축 1줄) */}
        {history.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="hud-mono-label text-[var(--text-muted)]">RECENT RUNS</span>
            {history.slice(0, 3).map((run) => (
              <div
                key={run.id}
                className="flex items-center justify-between rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-1.5 font-mono text-[11px] tabular-nums"
              >
                <span className="flex items-center gap-2 text-[var(--text-secondary)]">
                  {run.status === 'error' ? (
                    <AlertCircle size={12} className="text-[var(--status-alert)]" />
                  ) : (
                    <CheckCircle2 size={12} className="text-[var(--signal)]" />
                  )}
                  <span>{formatTime(run.started_at)}</span>
                  <span className="text-[var(--text-dim)]">{run.trigger === 'auto' ? 'AUTO' : 'MAN'}</span>
                </span>
                <span className="font-bold text-[var(--accent)]">+{run.added_count}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 푸터 */}
      <div className="flex items-center justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-void)]/60 px-5 py-3">
        <Button variant="secondary" size="xs" onClick={handleClose}>
          닫기
        </Button>
        {!IS_STATIC_MODE && (
          <Button variant="primary" size="xs" onClick={handleSave} disabled={saving}>
            {saving ? '저장 중' : '설정 저장'}
          </Button>
        )}
      </div>
    </AppDialog>
  );
}
