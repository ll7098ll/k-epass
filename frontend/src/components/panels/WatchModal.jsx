import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  Plus,
  Trash2,
  X,
  CheckCheck,
  Rss,
  BellRing,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect } from '../ui/Select';
import { AppSwitch } from '../ui/Controls';
import { apiFetch, API_BASE, IS_STATIC_MODE } from '../../api/client';
import { POLICY_CATEGORY_OPTIONS, DOC_TYPE_OPTIONS, POLICY_REGIONS } from '../../constants/categories';
import { cn } from '../../lib/cn';

const IMPACT_OPTIONS = [
  { value: '전체', label: '모든 영향도' },
  { value: 'HIGH', label: '주요 정책(HIGH)만' },
  { value: 'MEDIUM', label: '보통(MEDIUM)' },
];

export default function WatchModal({
  isOpen,
  onClose,
  onOpenPolicyById,
  onNotificationsChanged,
  onNotify,
  initialRegion = null,
}) {
  const [tab, setTab] = useState(() => (initialRegion ? 'rules' : 'notifications')); // 'notifications' | 'rules'
  const [rules, setRules] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // 신규 규칙 폼
  const [name, setName] = useState(() =>
    initialRegion ? `${initialRegion} 주요 정책 감시` : ''
  );
  const [keywords, setKeywords] = useState('');
  const [category, setCategory] = useState('전체');
  const [region, setRegion] = useState(() => initialRegion || '전체');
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
        onNotify('브라우저 데스크톱 알림이 활성화되었습니다.', 'success');
      }
    } catch {}
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      if (onNotify) onNotify('워치리스트 규칙 이름을 입력해 주세요.', 'error');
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
        if (onNotify) onNotify(err.detail || '규칙을 등록하지 못했습니다.', 'error');
        return;
      }
      const created = await res.json();
      setName('');
      setKeywords('');
      setWebhookUrl('');
      await refreshData();
      if (onNotify) {
        onNotify(
          `워치리스트 '${created.name}' 등록 완료 (최근 매칭 ${created.matched_recent_count ?? 0}건)`,
          'success'
        );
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
      if (onNotify) onNotify('워치리스트 규칙을 삭제했습니다.', 'info');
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
      if (onNotify) onNotify('맞춤 RSS 2.0 피드 URL을 복사했습니다.', 'success');
    } catch {}
  };

  return (
    <AppDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      maxWidthClass="max-w-[640px]"
      ariaLabel="워치리스트 알림 센터"
    >
      {/* 헤더 */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)]">
            <Bell size={15} />
          </span>
          <div>
            <h2 className="text-[15.5px] font-bold text-[var(--text-primary)] leading-tight">
              워치리스트 · 실시간 알림 센터
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              관심 키워드·지역·입법 규칙 자동 감지 · 데스크톱/Webhook 알림 · RSS 발행
            </p>
          </div>
        </div>
        <Button variant="ghost" size="iconSm" onClick={onClose} aria-label="닫기">
          <X size={17} />
        </Button>
      </div>

      {/* 탭 바 */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-2.5">
        <div className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={cn(
              'inline-flex h-7.5 items-center gap-1.5 rounded-[7px] px-3 text-[12px] font-medium transition-all',
              tab === 'notifications'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                : 'text-[var(--text-secondary)]'
            )}
          >
            <span>알림함</span>
            {unreadCount > 0 && (
              <Badge variant="alert" size="xs" className="tabular-nums">{unreadCount}</Badge>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('rules')}
            className={cn(
              'inline-flex h-7.5 items-center gap-1.5 rounded-[7px] px-3 text-[12px] font-medium transition-all',
              tab === 'rules'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                : 'text-[var(--text-secondary)]'
            )}
          >
            <span>알림 규칙 ({rules.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {browserNotifPerm === 'default' && (
            <Button variant="secondary" size="xs" onClick={handleRequestBrowserPermission}>
              <BellRing size={12} />
              <span>데스크톱 알림 허용</span>
            </Button>
          )}
          {tab === 'notifications' && unreadCount > 0 && (
            <Button variant="ghost" size="xs" onClick={handleMarkAllRead}>
              <CheckCheck size={13} />
              <span>모두 읽음</span>
            </Button>
          )}
        </div>
      </div>

      {/* 본문 */}
      <div className="max-h-[460px] overflow-y-auto px-5 py-4 flex flex-col gap-4">
        {tab === 'notifications' ? (
          notifications.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center gap-2">
              <p className="text-[14px] font-bold text-[var(--text-primary)]">수신된 워치리스트 알림이 없습니다</p>
              <p className="text-[12.5px] text-[var(--text-muted)]">
                '알림 규칙' 탭에서 관심 키워드(예: 늘봄학교, 고교학점제)나 지역을 등록해 보세요.
              </p>
              <Button variant="primary" size="sm" className="mt-1" onClick={() => setTab('rules')}>
                <Plus size={13} />
                <span>첫 워치리스트 규칙 만들기</span>
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenPolicyById) onOpenPolicyById(n.doc_id);
                  }}
                  className={cn(
                    'w-full rounded-[11px] border p-3 text-left transition-colors hover:border-[var(--accent-border)]',
                    n.is_read
                      ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                      : 'border-[var(--accent-border)] bg-[var(--accent-soft)]/40'
                  )}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="font-semibold text-[var(--accent)]">{n.matched_reason}</span>
                    <span className="text-[var(--text-muted)]">{n.source_name}</span>
                  </div>
                  <div className="line-clamp-2 text-[13px] font-semibold text-[var(--text-primary)]">
                    {n.title}
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <>
            {/* 규칙 생성 폼 */}
            <form
              onSubmit={handleCreateRule}
              className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 flex flex-col gap-3"
            >
              <div className="text-[12.5px] font-bold text-[var(--text-primary)]">새 워치리스트 규칙 추가</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="규칙 이름 (예: 경기 늘봄학교 모니터링)"
                  className="h-9 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <input
                  type="text"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  placeholder="키워드 쉼표 구분 (예: 늘봄, 돌봄, 유보통합)"
                  className="h-9 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <AppSelect
                  value={category}
                  onValueChange={setCategory}
                  options={POLICY_CATEGORY_OPTIONS.map((c) => ({ value: c.value, label: c.value === '전체' ? '모든 분야' : c.label }))}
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
                  ariaLabel="문서 유형"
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
                  placeholder="(선택) Slack / Teams / Discord HTTPS Webhook URL"
                  className="h-9 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              )}

              <div className="flex justify-end">
                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  <Plus size={13} />
                  <span>{submitting ? '등록 중...' : '알림 규칙 등록'}</span>
                </Button>
              </div>
            </form>

            {/* 등록된 규칙 목록 */}
            <div className="flex flex-col gap-2">
              {rules.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">
                  등록된 워치리스트 규칙이 없습니다.
                </p>
              ) : (
                rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-bold text-[var(--text-primary)]">{r.name}</span>
                        {r.has_webhook && <Badge variant="ok" size="xs">Webhook</Badge>}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                        {r.keywords && <span>키워드: {r.keywords}</span>}
                        {r.category !== '전체' && <span>· {r.category}</span>}
                        {r.region !== '전체' && <span>· {r.region}</span>}
                        {r.doc_type !== '전체' && <span>· {r.doc_type}</span>}
                        {r.impact_level !== '전체' && <span>· {r.impact_level}</span>}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!IS_STATIC_MODE && (
                        <Button
                          variant="ghost"
                          size="iconXs"
                          title="맞춤 RSS 피드 URL 복사"
                          onClick={() => handleCopyRss(r.id)}
                        >
                          <Rss size={13} />
                        </Button>
                      )}
                      <AppSwitch
                        checked={r.enabled}
                        onCheckedChange={() => handleToggleRule(r)}
                        ariaLabel={`${r.name} 활성화 전환`}
                      />
                      <Button
                        variant="ghost"
                        size="iconXs"
                        onClick={() => handleDeleteRule(r.id)}
                        aria-label="규칙 삭제"
                        className="text-[var(--text-muted)] hover:text-[var(--status-alert)]"
                      >
                        <Trash2 size={13} />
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
