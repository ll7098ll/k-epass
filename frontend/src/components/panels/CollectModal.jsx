import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Landmark,
  BookOpen,
  Newspaper,
  Scale,
  Globe2,
  Radio,
  Clock,
  Activity,
  FileSearch,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect } from '../ui/Select';
import { AppSwitch, AppCheckbox, ProgressBar } from '../ui/Controls';
import { IS_STATIC_MODE, apiFetch } from '../../api/client';
import { cn } from '../../lib/cn';

const SOURCE_GROUPS = [
  {
    id: 'press',
    label: '공식 보도자료',
    desc: '교육부 · 전국 16개 시도교육청 · 해외 주요국 및 OECD·UNESCO',
    icon: Landmark,
  },
  {
    id: 'research',
    label: '국책연구기관',
    desc: 'KEDI · 한국교육과정평가원 · KERIS · 한국직업능력연구원',
    icon: BookOpen,
  },
  {
    id: 'media',
    label: '교육 언론',
    desc: '한국교육신문 · 에듀프레스 · 한국대학신문 · 베리타스알파',
    icon: Newspaper,
  },
  {
    id: 'legislation',
    label: '정책·입법',
    desc: '정책브리핑(교육) · 국회 교육위원회 의안 · 교육부 행정예고',
    icon: Scale,
  },
  {
    id: 'academic',
    label: '해외·학술',
    desc: 'arXiv 교육 연구 · World Bank Education · Brookings',
    icon: Globe2,
  },
];

const INTERVAL_OPTIONS = [
  { value: '10', label: '10분마다' },
  { value: '20', label: '20분마다 (기본)' },
  { value: '30', label: '30분마다' },
  { value: '60', label: '1시간마다' },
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
}) {
  const [draftOverride, setDraftOverride] = useState(null);
  const [history, setHistory] = useState([]);
  const [channelHealth, setChannelHealth] = useState(null);
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichingFulltext, setEnrichingFulltext] = useState(false);
  const [saving, setSaving] = useState(false);

  const enabled = draftOverride?.enabled ?? (config ? Boolean(config.enabled) : true);
  const intervalMinutes = draftOverride?.intervalMinutes ?? (Number(config?.interval_minutes) || 20);
  const enabledGroups =
    draftOverride?.enabledGroups ??
    (Array.isArray(config?.enabled_groups) && config.enabled_groups.length > 0
      ? config.enabled_groups
      : ['press', 'research', 'media', 'legislation', 'academic']);

  const setEnabled = (next) =>
    setDraftOverride((prev) => ({ ...(prev || {}), enabled: next }));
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
    if (!isOpen) return;
    let active = true;
    apiFetch('/api/autosave/history?limit=5')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (active && Array.isArray(data)) setHistory(data);
      })
      .catch(() => {});
    apiFetch('/api/channels/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setChannelHealth(data);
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
  const pct = total > 0 ? Math.min(100, Math.round((scanned / total) * 100)) : 0;

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      maxWidthClass="max-w-[590px]"
      ariaLabel="자료 수집 제어 센터"
    >
      {/* 헤더 */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Radio size={15} className={isCollecting ? 'animate-pulse' : undefined} />
          </span>
          <div>
            <h2 className="text-[15.5px] font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-tight">
              자료 수집 제어 센터
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              42개 국내외 공식·연구·언론·입법·학술 채널 파이프라인
            </p>
          </div>
        </div>
        <Button variant="ghost" size="iconSm" onClick={handleClose} aria-label="닫기">
          <X size={17} />
        </Button>
      </div>

      {/* 본문 */}
      <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-5">
        {/* 1. 실시간 SSE 수집 상태 & 즉시 실행 */}
        <div
          className={cn(
            'rounded-[13px] border p-4 flex flex-col gap-3',
            isCollecting
              ? 'border-[var(--accent-border)] bg-[color-mix(in_oklch,var(--accent-soft)_55%,var(--bg-canvas))]'
              : 'border-[var(--border-default)] bg-[var(--bg-canvas)]'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              {isCollecting ? (
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-bold text-[var(--accent)]">
                    최신 자료를 수집하고 있습니다
                  </span>
                  <Badge variant="signal" size="xs" className="tabular-nums">
                    +{added}건
                  </Badge>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-bold text-[var(--text-primary)]">
                    {IS_STATIC_MODE
                      ? 'GitHub Pages 자동 스냅샷 모드'
                      : enabled
                        ? '자동 수집 활성화됨'
                        : '수동 수집 모드'}
                  </span>
                  <Badge variant={IS_STATIC_MODE || enabled ? 'ok' : 'neutral'} size="xs">
                    {IS_STATIC_MODE ? 'AUTO 30M' : enabled ? 'ON' : 'OFF'}
                  </Badge>
                </div>
              )}

              <div className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
                {isCollecting ? (
                  <>
                    채널 스캔 {scanned} / {total} ({pct}%)
                  </>
                ) : IS_STATIC_MODE ? (
                  <>
                    GitHub Actions가 매시 정각·30분 배포 목표로 자동 수집합니다
                    {config?.generated_at && (
                      <>
                        {' '}· 스냅샷 {formatTime(config.generated_at)}
                        {config.trigger_event === 'schedule'
                          ? ' (자동)'
                          : config.trigger_event === 'workflow_dispatch'
                            ? ' (수동)'
                            : ''}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {enabled ? `다음 예정 ${formatTime(config?.next_run_at)}` : '원할 때만 수동으로 가져옵니다'}
                    {config?.last_run?.finished_at && (
                      <> · 최근 {formatTime(config.last_run.finished_at)} (+{config.last_run.added_count}건)</>
                    )}
                  </>
                )}
              </div>
            </div>

            {!IS_STATIC_MODE && (
              <Button variant="primary" size="sm" onClick={onCollectNow} disabled={isCollecting}>
                <RefreshCw size={13} className={isCollecting ? 'icon-spin' : undefined} />
                <span>{isCollecting ? '수집 중...' : '지금 새 자료 가져오기'}</span>
              </Button>
            )}
          </div>

          {isCollecting && <ProgressBar value={scanned} max={total} animated />}
        </div>

        {/* 2. 자동 수집 스위치 & 간격 (로컬 서버 모드에서만 변경 가능) */}
        {!IS_STATIC_MODE && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
            <div>
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">자동 수집</div>
              <div className="text-[11.5px] text-[var(--text-muted)]">백그라운드 주기 동기화</div>
            </div>
            <AppSwitch
              checked={enabled}
              onCheckedChange={setEnabled}
              ariaLabel="자동 수집 켜기 또는 끄기"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
            <div>
              <div className="text-[13px] font-semibold text-[var(--text-primary)]">수집 간격</div>
              <div className="text-[11.5px] text-[var(--text-muted)]">체크 주기 선택</div>
            </div>
            <AppSelect
              value={String(intervalMinutes)}
              onValueChange={(v) => setIntervalMinutes(Number(v))}
              options={INTERVAL_OPTIONS}
              ariaLabel="수집 간격"
              icon={Clock}
              className="min-w-[132px]"
            />
          </div>
        </div>
        )}

        {/* 3. 수집 대상 기관 카드 체크리스트 */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-[var(--text-secondary)]">수집 대상 채널 그룹</span>
            <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {enabledGroups.length} / {SOURCE_GROUPS.length} 활성
            </span>
          </div>
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
            {SOURCE_GROUPS.map((grp) => {
              const Icon = grp.icon;
              const checked = enabledGroups.includes(grp.id);
              const count = docTypeCounts[grp.id] || 0;
              return (
                <div
                  key={grp.id}
                  onClick={() => toggleGroup(grp.id)}
                  className={cn(
                    'flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors',
                    checked ? 'bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]' : 'bg-[var(--bg-canvas)]/60 opacity-75 hover:opacity-100'
                  )}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className="pt-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <AppCheckbox
                        checked={checked}
                        onCheckedChange={() => toggleGroup(grp.id)}
                        ariaLabel={grp.label}
                      />
                    </div>
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      <Icon size={13.5} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {grp.label}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] leading-snug">
                        {grp.desc}
                      </div>
                    </div>
                  </div>
                  <Badge variant="neutral" size="xs" className="shrink-0 tabular-nums">
                    {count.toLocaleString()}건
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4. 42개 채널 헬스 모니터 & 첨부 공문서 파싱 도구 */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
              <Activity size={13} className="text-[var(--accent)]" />
              <span>채널 헬스 모니터</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {!IS_STATIC_MODE && onEnrichFulltext && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={handleEnrichFulltext}
                  disabled={enrichingFulltext || enriching || isCollecting}
                >
                  <FileSearch size={12} className={enrichingFulltext ? 'icon-spin' : undefined} />
                  <span>{enrichingFulltext ? '원문 보강 중...' : '원문·첨부 일괄 보강'}</span>
                </Button>
              )}
              {!IS_STATIC_MODE && onEnrichAttachments && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={handleEnrich}
                  disabled={enriching || enrichingFulltext || isCollecting}
                >
                  <FileSearch size={12} className={enriching ? 'icon-spin' : undefined} />
                  <span>{enriching ? '첨부 파싱 중...' : '첨부만 추출'}</span>
                </Button>
              )}
              {channelHealth && channelHealth.monitored_count > 0 && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setShowHealthDetails((v) => !v)}
                >
                  <span>{showHealthDetails ? '접기' : '상세 보기'}</span>
                  {showHealthDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </Button>
              )}
            </div>
          </div>

          <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="ok" size="xs">
                  정상 {channelHealth?.healthy_count ?? 0}
                </Badge>
                <Badge variant="neutral" size="xs">
                  주의 {channelHealth?.warning_count ?? 0}
                </Badge>
                <Badge variant={(channelHealth?.error_count ?? 0) > 0 ? 'alert' : 'outline'} size="xs">
                  장애 {channelHealth?.error_count ?? 0}
                </Badge>
              </div>
              <span className="text-[11.5px] text-[var(--text-muted)]">
                원문 전문 {stats?.fulltext_count ?? 0} · 첨부 {stats?.parsed_attachments_count ?? 0}건 · FTS5{' '}
                {stats?.fts5_enabled ? '활성' : '표준'}
              </span>
            </div>

            {showHealthDetails && channelHealth?.channels?.length > 0 && (
              <div className="max-h-[180px] overflow-y-auto border-t border-[var(--border-subtle)] pt-2 flex flex-col gap-1">
                {channelHealth.channels.map((ch) => (
                  <div
                    key={ch.source_name}
                    className="flex items-center justify-between gap-2 rounded-[7px] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] tabular-nums"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {ch.health_level === 'healthy' ? (
                        <CheckCircle2 size={12} className="text-[var(--status-ok)] shrink-0" />
                      ) : ch.health_level === 'error' ? (
                        <AlertCircle size={12} className="text-[var(--status-alert)] shrink-0" />
                      ) : (
                        <AlertTriangle size={12} className="text-[var(--status-warm)] shrink-0" />
                      )}
                      <span className="truncate font-medium text-[var(--text-primary)]">{ch.source_name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>성공률 {ch.success_rate}%</span>
                      <span>{ch.last_latency_ms}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 5. 최근 수집 이력 (실패 채널 투명 공개) */}
        {history.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-bold text-[var(--text-secondary)]">최근 수집 기록</span>
            <div className="flex flex-col gap-1.5">
              {history.map((run) => (
                <div
                  key={run.id}
                  className="flex flex-col gap-1.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] tabular-nums"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                      {run.status === 'error' ? (
                        <AlertCircle size={13.5} className="text-[var(--status-alert)] shrink-0" />
                      ) : (
                        <CheckCircle2 size={13.5} className="text-[var(--status-ok)] shrink-0" />
                      )}
                      <Badge variant="outline" size="xs">
                        {run.trigger === 'auto' ? '자동' : '수동'}
                      </Badge>
                      <span className="text-[var(--text-muted)]">{formatTime(run.started_at)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {run.failed_count > 0 && (
                        <span className="text-[11px] font-medium text-[var(--status-alert)]">
                          미응답 {run.failed_count}
                        </span>
                      )}
                      <span className="font-semibold text-[var(--text-primary)]">
                        새 자료 +{run.added_count}건
                      </span>
                    </div>
                  </div>
                  {Array.isArray(run.failed_sources) && run.failed_sources.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10.5px] text-[var(--text-muted)]">
                      <span>미응답·0건 채널:</span>
                      {run.failed_sources.slice(0, 6).map((src) => (
                        <span
                          key={src}
                          className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)]"
                        >
                          {src}
                        </span>
                      ))}
                      {run.failed_sources.length > 6 && (
                        <span>외 {run.failed_sources.length - 6}곳</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 푸터 */}
      <div className="flex items-center justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-canvas)] px-5 py-3.5">
        <Button variant="secondary" size="sm" onClick={handleClose}>
          닫기
        </Button>
        {!IS_STATIC_MODE && (
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? '저장 중...' : '설정 저장'}
          </Button>
        )}
      </div>
    </AppDialog>
  );
}
