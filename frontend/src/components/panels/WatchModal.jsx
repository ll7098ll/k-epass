import React, { useState, useEffect, useCallback } from 'react';
import { Bell, Plus, Trash2, X, CheckCheck, Rss, BellRing, Radio } from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect } from '../ui/Select';
import { AppSwitch } from '../ui/Controls';
import { AppTooltip } from '../ui/Tooltip';
import { apiFetch, API_BASE, IS_STATIC_MODE } from '../../api/client';
import { POLICY_CATEGORY_OPTIONS, DOC_TYPE_OPTIONS, POLICY_REGIONS } from '../../constants/categories';
import { cn } from '../../lib/cn';

const IMPACT_OPTIONS = [
  { value: '전체', label: '모든 영향도' },
  { value: 'HIGH', label: 'HIGH만' },
  { value: 'MEDIUM', label: 'MEDIUM' },
];

/**
 * Signal Radar & Watchlist Console
 * - 규칙 생성 폼을 '+ 센서 추가' 토글 내부로 수납해 깔끔한 시그널 인박스 유지
 */
export default function WatchModal({
  isOpen,
  onClose,
  onOpenPolicyById,
  onNotificationsChanged,
  onNotify,
}) {
  const [tab, setTab] = useState('notifications');
  const [rules, setRules] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showAddForm, setShowAddForm] = useState(false);

  const [name, setName] = useState('');
  const [keywords, setKeywords] = useState('');
  const [category, setCategory] = useState('전체');
  const [region, setRegion] = useState('전체');
  const [docType, setDocType] = useState('전체');
  const [impactLevel, setImpactLevel] = useState('전체');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [browserNotifPerm, setBrowserNotifPerm] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const refreshData = useCallback(async () => {
    try {
      const [rRes, nRes] = await Promise.all([
        apiFetch('/api/watch/rules'),
        apiFetch('/api/watch/notifications?limit=30'),
      ]);
      if (rRes.ok) setRules(await rRes.json());
      if (nRes.ok) {
        const nd = await nRes.json();
        setNotifications(nd.items || []);
        setUnreadCount(nd.unread_count || 0);
        if (onNotificationsChanged) onNotificationsChanged(nd.unread_count || 0);
      }
    } catch {}
  }, [onNotificationsChanged]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = window.setTimeout(() => {
      refreshData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, refreshData]);

  const handleRequestBrowserPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifPerm(perm);
      if (perm === 'granted' && onNotify) {
        onNotify('데스크톱 알림이 활성화되었습니다.', 'success');
      }
    } catch {}
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      if (onNotify) onNotify('센서 이름을 입력해 주세요.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/watch/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          keywords: keywords.trim(),
          category,
          region,
          doc_type: docType,
          impact_level: impactLevel,
          webhook_url: webhookUrl.trim() || null,
          enabled: true,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (onNotify) onNotify(err.detail || '규칙 등록 실패', 'error');
        return;
      }
      const created = await res.json();
      setName('');
      setKeywords('');
      setWebhookUrl('');
      setShowAddForm(false);
      await refreshData();
      if (onNotify) {
        onNotify(`감시 센서 '${created.name}' 등록 완료`, 'success');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRule = async (rule) => {
    const res = await apiFetch(`/api/watch/rules/${rule.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !rule.enabled }),
    });
    if (res.ok) refreshData();
  };

  const handleDeleteRule = async (ruleId) => {
    const res = await apiFetch(`/api/watch/rules/${ruleId}`, { method: 'DELETE' });
    if (res.ok) {
      refreshData();
      if (onNotify) onNotify('감시 센서를 삭제했습니다.', 'info');
    }
  };

  const handleMarkAllRead = async () => {
    const res = await apiFetch('/api/watch/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      if (onNotificationsChanged) onNotificationsChanged(0);
    }
  };

  const handleCopyRss = async (ruleId) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8000';
    const url = `${origin}${API_BASE}/api/rss?rule_id=${ruleId}`;
    try {
      await navigator.clipboard.writeText(url);
      if (onNotify) onNotify('RSS 2.0 피드 URL을 복사했습니다.', 'success');
    } catch {}
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClass="max-w-[580px]"
      ariaLabel="워치리스트 시그널 레이더"
    >
      {/* 헤더 + 2-아이콘 탭 */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-void)]/70 px-4 py-3">
        <div className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-semibold transition-colors',
              tab === 'notifications'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <Bell size={12.5} />
            <span>시그널</span>
            {unreadCount > 0 && (
              <Badge variant="alert" size="xs" className="font-mono">
                {unreadCount}
              </Badge>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-semibold transition-colors',
              tab === 'rules'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <Radio size={12.5} />
            <span>센서 ({rules.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {browserNotifPerm === 'default' && (
            <AppTooltip content="데스크톱 알림 허용">
              <Button variant="secondary" size="iconXs" onClick={handleRequestBrowserPermission}>
                <BellRing size={13} />
              </Button>
            </AppTooltip>
          )}
          {tab === 'notifications' && unreadCount > 0 && (
            <AppTooltip content="모두 읽음">
              <Button variant="ghost" size="iconXs" onClick={handleMarkAllRead}>
                <CheckCheck size={14} />
              </Button>
            </AppTooltip>
          )}
          {tab === 'rules' && (
            <Button
              variant={showAddForm ? 'secondary' : 'primary'}
              size="xs"
              onClick={() => setShowAddForm((v) => !v)}
            >
              <Plus size={12} />
              <span>{showAddForm ? '닫기' : '센서 추가'}</span>
            </Button>
          )}
          <Button variant="ghost" size="iconXs" onClick={onClose} aria-label="닫기">
            <X size={15} />
          </Button>
        </div>
      </div>

      {/* 본문 */}
      <div className="max-h-[460px] overflow-y-auto p-4 flex flex-col gap-3">
        {tab === 'notifications' ? (
          notifications.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center gap-2.5">
              <span className="hud-mono-label text-[var(--text-muted)]">NO INCOMING SIGNALS</span>
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  setTab('rules');
                  setShowAddForm(true);
                }}
              >
                <Plus size={12} />
                <span>첫 감시 센서 등록</span>
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenPolicyById) onOpenPolicyById(n.doc_id);
                  }}
                  className={cn(
                    'hud-row w-full rounded-[9px] border p-2.5 text-left',
                    n.is_read
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70'
                      : 'border-[var(--accent-border)] bg-[var(--accent-soft)]/50'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="font-sans font-semibold text-[var(--accent)]">
                      {n.matched_reason}
                    </span>
                    <span className="text-[var(--text-muted)]">{n.source_name}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {n.title}
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <>
            {showAddForm && (
              <form
                onSubmit={handleCreateRule}
                className="rounded-[11px] border border-[var(--accent-border)] bg-[var(--bg-canvas)] p-3.5 flex flex-col gap-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="센서 이름 (예: 경기 늘봄 감시)"
                    className="h-8.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  <input
                    type="text"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    placeholder="키워드 쉼표 구분 (늘봄, AI)"
                    className="h-8.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  <AppSelect
                    value={category}
                    onValueChange={setCategory}
                    options={POLICY_CATEGORY_OPTIONS.map((c) => ({
                      value: c.value,
                      label: c.value === '전체' ? '모든 분야' : c.label,
                    }))}
                    ariaLabel="분야"
                    fullWidth
                  />
                  <AppSelect
                    value={region}
                    onValueChange={setRegion}
                    options={POLICY_REGIONS}
                    ariaLabel="지역"
                    fullWidth
                  />
                  <AppSelect
                    value={docType}
                    onValueChange={setDocType}
                    options={DOC_TYPE_OPTIONS}
                    ariaLabel="유형"
                    fullWidth
                  />
                  <AppSelect
                    value={impactLevel}
                    onValueChange={setImpactLevel}
                    options={IMPACT_OPTIONS}
                    ariaLabel="영향도"
                    fullWidth
                  />
                </div>
                {!IS_STATIC_MODE && (
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="(선택) Slack / Teams / Discord HTTPS Webhook"
                    className="h-8 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                )}
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="xs" disabled={submitting}>
                    <Plus size={12} />
                    <span>{submitting ? '등록 중' : '등록'}</span>
                  </Button>
                </div>
              </form>
            )}

            <div className="flex flex-col gap-1.5">
              {rules.length === 0 ? (
                <p className="py-8 text-center font-mono text-[11.5px] text-[var(--text-muted)]">
                  NO ACTIVE SENSORS
                </p>
              ) : (
                rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)]/80 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full shrink-0',
                            r.enabled ? 'bg-[var(--signal)]' : 'bg-[var(--text-dim)]'
                          )}
                        />
                        <span className="truncate text-[12.5px] font-bold text-[var(--text-primary)]">
                          {r.name}
                        </span>
                        {r.has_webhook && (
                          <Badge variant="ok" size="xs">
                            HOOK
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                        {r.keywords && <span>#{r.keywords}</span>}
                        {r.category !== '전체' && <span>· {r.category}</span>}
                        {r.region !== '전체' && <span>· {r.region}</span>}
                        {r.impact_level !== '전체' && <span>· {r.impact_level}</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!IS_STATIC_MODE && (
                        <AppTooltip content="맞춤 RSS 피드 URL 복사">
                          <Button variant="ghost" size="iconXs" onClick={() => handleCopyRss(r.id)}>
                            <Rss size={12.5} />
                          </Button>
                        </AppTooltip>
                      )}
                      <AppSwitch
                        checked={r.enabled}
                        onCheckedChange={() => handleToggleRule(r)}
                        ariaLabel={`${r.name} 전환`}
                        size="sm"
                      />
                      <Button
                        variant="ghost"
                        size="iconXs"
                        onClick={() => handleDeleteRule(r.id)}
                        aria-label="삭제"
                        className="text-[var(--text-muted)] hover:text-[var(--status-alert)]"
                      >
                        <Trash2 size={12.5} />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </AppDialog>
  );
}
