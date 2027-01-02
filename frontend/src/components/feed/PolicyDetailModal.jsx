import React, { useState, useEffect } from 'react';
import {
  X,
  ExternalLink,
  Download,
  Paperclip,
  Bookmark,
  Link2,
  Sparkles,
  Calendar,
  Building2,
  Globe2,
  GraduationCap,
  Users,
  FileText,
  Layers,
  StickyNote,
  Save,
  Languages,
  Bot,
  Compass,
  RefreshCw,
  FileCheck2,
} from 'lucide-react';
import { AppSheet } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge, CategoryBadge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import { AppSelect } from '../ui/Select';
import { apiFetch, IS_STATIC_MODE } from '../../api/client';
import {
  getCategoryLabel,
  getCategoryColorVar,
  DOC_TYPE_LABEL,
} from '../../constants/categories';
import { cn } from '../../lib/cn';

const REVIEW_STATUS_OPTIONS = [
  { value: 'unread', label: '미확인' },
  { value: 'reviewing', label: '검토중' },
  { value: 'applied', label: '업무반영' },
];

const CONTENT_STATUS_META = {
  full: { label: '원문 전문', variant: 'accent' },
  partial: { label: '핵심 발췌', variant: 'neutral' },
  stub: { label: '원문 미수집', variant: 'outline' },
  failed: { label: '수집 제한', variant: 'outline' },
};

export default function PolicyDetailModal({
  policy,
  onClose,
  isBookmarked,
  onToggleBookmark,
  onOpenPolicyById,
  onUpdatePolicy,
  collections = [],
  aiConfig = null,
  onSaveWorkspaceNote,
  onNotify,
}) {
  const [bodyTabState, setBodyTabState] = useState({ docId: null, tab: null });
  const [relatedState, setRelatedState] = useState({ docId: null, items: [] });
  const [noteDraft, setNoteDraft] = useState(null);
  const [savingNote, setSavingNote] = useState(false);
  const [aiWorking, setAiWorking] = useState(false);
  const [fetchingFulltext, setFetchingFulltext] = useState(false);

  const hasAttachmentText = Boolean(policy?.attachment_text && policy.attachment_text.trim().length >= 30);
  const defaultBodyTab =
    hasAttachmentText && (policy?.content_status === 'stub' || (policy?.content || '').length < 220)
      ? 'attachment'
      : 'web';
  const activeBodyTab =
    policy?.id && bodyTabState.docId === policy.id && bodyTabState.tab
      ? bodyTabState.tab
      : defaultBodyTab;

  const relatedPolicies = policy?.id && relatedState.docId === policy.id ? relatedState.items : [];
  const wsCollectionId =
    policy?.id && noteDraft?.docId === policy.id
      ? noteDraft.collectionId
      : policy?.workspace?.collection_id || 1;
  const wsStatus =
    policy?.id && noteDraft?.docId === policy.id
      ? noteDraft.status
      : policy?.workspace?.status || 'reviewing';
  const wsMemo =
    policy?.id && noteDraft?.docId === policy.id
      ? noteDraft.memo
      : policy?.workspace?.memo || '';

  const updateNoteDraft = (patch) => {
    if (!policy?.id) return;
    setNoteDraft({
      docId: policy.id,
      collectionId: wsCollectionId,
      status: wsStatus,
      memo: wsMemo,
      ...patch,
    });
  };

  useEffect(() => {
    if (!policy?.id) return undefined;
    let active = true;
    const targetId = policy.id;

    apiFetch(`/api/documents/${targetId}/related?top_k=5`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.related)) {
          setRelatedState({ docId: targetId, items: data.related });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [policy?.id]);

  const handleSaveMemo = async () => {
    if (!policy || !onSaveWorkspaceNote || savingNote) return;
    setSavingNote(true);
    try {
      await onSaveWorkspaceNote(policy, {
        collection_id: Number(wsCollectionId) || 1,
        status: wsStatus,
        memo: wsMemo,
      });
    } finally {
      setSavingNote(false);
    }
  };

  const handleFetchFulltext = async () => {
    if (!policy || fetchingFulltext || IS_STATIC_MODE) return;
    setFetchingFulltext(true);
    try {
      const res = await apiFetch(`/api/documents/${policy.id}/fetch-fulltext`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (onNotify) onNotify(err.detail || '원문을 다시 가져오지 못했습니다.', 'error');
        return;
      }
      const data = await res.json();
      if (data?.document && onUpdatePolicy) {
        onUpdatePolicy(data.document);
      }
      if (onNotify) {
        const st = data?.document?.content_status;
        if (st === 'full') {
          onNotify('원문(및 첨부 공문서) 전문을 성공적으로 보강했습니다.', 'success');
        } else if (st === 'partial') {
          onNotify('원문 핵심 발췌 내용을 보강했습니다.', 'info');
        } else {
          onNotify('원문 사이트 접근 제한 또는 본문 미제공으로 추가 추출이 제한되었습니다.', 'info');
        }
      }
    } catch {
      if (onNotify) onNotify('원문 보강 요청 중 오류가 발생했습니다.', 'error');
    } finally {
      setFetchingFulltext(false);
    }
  };

  const handleLocalAiAction = async (kind) => {
    if (!policy || aiWorking || IS_STATIC_MODE) return;
    setAiWorking(true);
    try {
      const endpoint = kind === 'translate' ? `/api/ai/translate/${policy.id}` : `/api/ai/summarize/${policy.id}`;
      const res = await apiFetch(endpoint, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (onNotify) onNotify(err.detail || '로컬 AI 요청에 실패했습니다.', 'error');
        return;
      }
      const updated = await res.json();
      if (onUpdatePolicy) onUpdatePolicy(updated);
      if (onNotify) {
        onNotify(
          kind === 'translate' ? '로컬 AI 한국어 번역을 저장했습니다.' : '로컬 AI 4요소 정책 요약을 반영했습니다.',
          'success'
        );
      }
    } finally {
      setAiWorking(false);
    }
  };

  const canUseLocalAi = Boolean(
    !IS_STATIC_MODE &&
      aiConfig?.enabled &&
      !aiConfig?.zero_ai_strict_mode &&
      aiConfig?.provider &&
      aiConfig.provider !== 'none'
  );

  const primaryUrl =
    policy?.canonical_url && !policy.canonical_url.includes('news.google.com')
      ? policy.canonical_url
      : policy?.url || '';

  const handleCopyLink = async () => {
    if (!primaryUrl) return;
    try {
      await navigator.clipboard.writeText(primaryUrl);
      if (onNotify) onNotify('원문 링크를 복사했습니다.', 'success');
    } catch {
      if (onNotify) onNotify('링크 복사에 실패했습니다.', 'error');
    }
  };

  const summaryLines = policy
    ? (policy.summary_3lines || '')
        .split('\n')
        .map((line) =>
          line
            .replace(/^[-*•\d.]+\s*/, '')
            .replace(/^\[원문\s*발췌\]\s*/, '')
            .trim()
        )
        .filter(Boolean)
    : [];

  const cleanedBody = policy
    ? (policy.translated_content || policy.content || '')
        .replace(/직장어린이집\s*설치의무\s*미이행\s*사업장\s*명단공표\s*/g, '')
        .replace(/위반사실의\s*공표\(영유아보육법\s*제?\d+조의?\d*\)\s*/g, '')
        .trim()
    : '';

  const keywords = policy
    ? (policy.keywords || '')
        .split(',')
        .map((k) => k.trim().replace(/^#/, ''))
        .filter(Boolean)
    : [];

  const isMinistry = Boolean(policy?.source_name && policy.source_name.includes('교육부'));
  const isGlobal = Boolean(policy && policy.lang && policy.lang !== 'ko');
  const statusMeta = CONTENT_STATUS_META[policy?.content_status || 'stub'] || CONTENT_STATUS_META.stub;

  return (
    <AppSheet
      open={Boolean(policy)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      ariaLabel="정책 상세 열람"
    >
      {policy && (
        <>
          {/* 상단 고정 헤더 */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-3.5 sm:px-6">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Badge variant={isMinistry ? 'accent' : isGlobal ? 'signal' : 'neutral'} size="sm">
                {isGlobal ? <Globe2 size={11} /> : <Building2 size={11} />}
                <span className="truncate max-w-[160px]">{policy.source_name}</span>
              </Badge>
              {policy.category && (
                <CategoryBadge
                  label={getCategoryLabel(policy.category)}
                  colorVar={getCategoryColorVar(policy.category)}
                />
              )}
              <Badge variant="outline" size="sm">
                {DOC_TYPE_LABEL[policy.doc_type || 'press'] || '보도자료'}
              </Badge>
              {policy.impact_level === 'HIGH' && (
                <Badge variant="alert" size="sm">
                  <Sparkles size={10.5} />
                  <span>주요 정책</span>
                </Badge>
              )}
              <Badge variant={statusMeta.variant} size="sm">
                {policy.content_status === 'full' && <FileCheck2 size={10.5} />}
                <span>{hasAttachmentText && policy.content_status === 'full' ? '원문·첨부 전문' : statusMeta.label}</span>
              </Badge>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {!IS_STATIC_MODE && (
                <AppTooltip content="원문 및 첨부 공문서 다시 가져오기">
                  <Button
                    variant="ghost"
                    size="iconSm"
                    onClick={handleFetchFulltext}
                    disabled={fetchingFulltext}
                    aria-label="원문 다시 가져오기"
                  >
                    <RefreshCw size={15} className={fetchingFulltext ? 'animate-spin text-[var(--accent)]' : undefined} />
                  </Button>
                </AppTooltip>
              )}
              <AppTooltip content={isBookmarked ? '저장 해제' : '자료 저장'}>
                <Button
                  variant={isBookmarked ? 'active' : 'ghost'}
                  size="iconSm"
                  onClick={() => onToggleBookmark(policy)}
                  aria-label={isBookmarked ? '저장 해제' : '자료 저장'}
                >
                  <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
                </Button>
              </AppTooltip>
              <AppTooltip content="닫기" shortcut="ESC">
                <Button variant="ghost" size="iconSm" onClick={onClose} aria-label="닫기">
                  <X size={17} />
                </Button>
              </AppTooltip>
            </div>
          </div>

          {/* 본문 에디토리얼 스크롤 영역 */}
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-7">
            <div className="mx-auto flex max-w-[65ch] flex-col gap-5">
              {/* 발행 메타 */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-[var(--text-muted)] tabular-nums">
                {policy.published_at && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar size={12.5} />
                    {new Date(policy.published_at).toLocaleString('ko-KR', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
                {policy.department && (
                  <span className="inline-flex items-center gap-1">
                    담당 부서: <strong className="font-semibold text-[var(--text-secondary)]">{policy.department}</strong>
                  </span>
                )}
              </div>

              {/* 구조화 정책 메타 칩 (학교급 · 대상 · 예산 · 주요 일정) */}
              {(policy.school_level || policy.target_audience || policy.budget_text || policy.deadline_date) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {policy.school_level && policy.school_level !== '전체' && (
                    <Badge variant="neutral" size="sm">
                      <GraduationCap size={11.5} />
                      <span>{policy.school_level}</span>
                    </Badge>
                  )}
                  {policy.target_audience && (
                    <Badge variant="outline" size="sm">
                      <Users size={11.5} />
                      <span>{policy.target_audience}</span>
                    </Badge>
                  )}
                  {policy.budget_text && (
                    <Badge variant="accent" size="sm" className="tabular-nums">
                      예산 {policy.budget_text}
                    </Badge>
                  )}
                  {policy.deadline_date && (
                    <Badge variant="alert" size="sm" className="tabular-nums">
                      기준일 {policy.deadline_date}
                    </Badge>
                  )}
                  {typeof policy.impact_score === 'number' && (
                    <Badge variant={policy.impact_score >= 72 ? 'alert' : 'neutral'} size="sm" className="tabular-nums">
                      영향도 {policy.impact_score}점{policy.impact_reasons ? ` · ${policy.impact_reasons}` : ''}
                    </Badge>
                  )}
                  {policy.secondary_categories &&
                    policy.secondary_categories.split(',').map((sc) => {
                      const trimmed = sc.trim();
                      if (!trimmed) return null;
                      return (
                        <Badge key={trimmed} variant="outline" size="sm">
                          +{getCategoryLabel(trimmed)}
                        </Badge>
                      );
                    })}
                </div>
              )}

              {/* 선택형 로컬 AI 원클릭 도구 (Ollama / LM Studio 활성화 시에만 노출) */}
              {canUseLocalAi && (
                <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--accent-border)]/70 bg-[var(--accent-soft)]/35 px-3 py-2">
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[var(--accent)]">
                    <Bot size={13} />
                    <span>로컬 AI ({aiConfig.model_name})</span>
                  </span>
                  {policy.lang !== 'ko' && (
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={aiWorking}
                      onClick={() => handleLocalAiAction('translate')}
                    >
                      <Languages size={12} />
                      <span>{aiWorking ? '처리 중...' : '한국어 번역'}</span>
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={aiWorking}
                    onClick={() => handleLocalAiAction('summarize')}
                  >
                    <Sparkles size={12} />
                    <span>{aiWorking ? '처리 중...' : '4요소 정책 펄스 요약'}</span>
                  </Button>
                </div>
              )}

              {/* 제목 */}
              <div>
                <h2 className="text-[20px] sm:text-[22px] font-extrabold leading-[1.38] tracking-[-0.025em] text-[var(--text-primary)] text-balance-ko">
                  {policy.translated_title || policy.title}
                </h2>
                {policy.lang !== 'ko' && policy.translated_title && (
                  <div className="mt-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                    <span className="mr-1.5 font-semibold text-[var(--text-secondary)]">원문 제목</span>
                    {policy.title}
                  </div>
                )}
              </div>

              {/* AI 정책 펄스 핵심 요약 카드 */}
              {summaryLines.length > 0 && (
                <div className="rounded-[12px] border border-[var(--accent-border)] bg-[color-mix(in_oklch,var(--accent-soft)_55%,var(--bg-surface))] p-4 flex flex-col gap-2.5">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--accent)]">
                    <Sparkles size={13} />
                    <span>핵심 정책 펄스 요약</span>
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {summaryLines.map((line, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[13.5px] leading-[1.65] text-[var(--text-primary)] text-pretty-ko"
                      >
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 본문 · 첨부 공문서 통합 열람 영역 */}
              <div className="flex flex-col gap-3">
                {hasAttachmentText && (
                  <div
                    role="tablist"
                    aria-label="원문 보기 전환"
                    className="inline-flex w-fit items-center gap-1 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeBodyTab === 'web'}
                      onClick={() => setBodyTabState({ docId: policy.id, tab: 'web' })}
                      className={cn(
                        'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium transition-all',
                        activeBodyTab === 'web'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <span>웹 본문</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeBodyTab === 'attachment'}
                      onClick={() => setBodyTabState({ docId: policy.id, tab: 'attachment' })}
                      className={cn(
                        'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-medium transition-all',
                        activeBodyTab === 'attachment'
                          ? 'bg-[var(--bg-surface)] text-[var(--accent)] font-semibold shadow-[var(--shadow-xs)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <FileText size={12} />
                      <span>첨부 공문서 전문 ({policy.attachment_text.length.toLocaleString()}자)</span>
                    </button>
                  </div>
                )}

                {activeBodyTab === 'attachment' && hasAttachmentText ? (
                  <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3.5 whitespace-pre-wrap text-[13.5px] leading-[1.78] text-[var(--text-secondary)] text-pretty-ko max-h-[520px] overflow-y-auto">
                    {policy.attachment_text}
                  </div>
                ) : (
                  <>
                    {cleanedBody && (
                      <div className="whitespace-pre-wrap text-[14.5px] leading-[1.82] text-[var(--text-secondary)] text-pretty-ko">
                        {cleanedBody}
                      </div>
                    )}
                    {(policy.content_status === 'stub' || policy.content_status === 'failed') &&
                      !hasAttachmentText &&
                      !IS_STATIC_MODE && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[11px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                          <span>현재 요약·안내문만 저장되어 있습니다. 원문 페이지와 첨부 공문서를 다시 조회할 수 있습니다.</span>
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={handleFetchFulltext}
                            disabled={fetchingFulltext}
                          >
                            <RefreshCw size={12} className={fetchingFulltext ? 'animate-spin' : undefined} />
                            <span>{fetchingFulltext ? '가져오는 중...' : '원문 다시 가져오기'}</span>
                          </Button>
                        </div>
                      )}
                  </>
                )}
              </div>

              {/* 첨부파일 다운로드 카드 */}
              {policy.attachment_url && (
                <a
                  href={policy.attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    'group flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-3',
                    'transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--accent)]">
                      <Paperclip size={14} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                        {policy.attachment_name || '첨부 파일 내려받기'}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)]">
                        {policy.attachment_parse_status === 'parsed'
                          ? '공식 기관 배포 첨부문서 · 본문 자동 추출 완료'
                          : '공식 기관 배포 첨부문서'}
                      </div>
                    </div>
                  </div>
                  <Download size={15} className="shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent)]" />
                </a>
              )}

              {/* 동일 정책 교차 출처 관련 자료 */}
              {Array.isArray(policy.related_story_docs) && policy.related_story_docs.length > 0 && (
                <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
                    <Layers size={13} className="text-[var(--accent)]" />
                    <span>동일 정책 교차 보도 · 관련 자료 ({policy.related_story_docs.length}건)</span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {policy.related_story_docs.map((peer) => (
                      <button
                        key={peer.id}
                        type="button"
                        onClick={() => onOpenPolicyById && onOpenPolicyById(peer.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)]"
                      >
                        <span className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                          {peer.title}
                        </span>
                        <Badge variant="outline" size="xs" className="shrink-0">
                          {peer.source_name}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 실무 검토 메모 · 폴더 배정 · 검토 상태 워크스페이스 */}
              {onSaveWorkspaceNote && (
                <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
                      <StickyNote size={13} className="text-[var(--accent)]" />
                      <span>실무 검토 메모 · 보관함 정리</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {collections.length > 0 && (
                        <AppSelect
                          value={String(wsCollectionId)}
                          onValueChange={(v) => updateNoteDraft({ collectionId: Number(v) })}
                          options={collections.map((c) => ({ value: String(c.id), label: c.name }))}
                          ariaLabel="스크랩 폴더"
                        />
                      )}
                      <AppSelect
                        value={wsStatus}
                        onValueChange={(v) => updateNoteDraft({ status: v })}
                        options={REVIEW_STATUS_OPTIONS}
                        ariaLabel="검토 상태"
                      />
                    </div>
                  </div>
                  <textarea
                    value={wsMemo}
                    onChange={(e) => updateNoteDraft({ memo: e.target.value })}
                    rows={2}
                    placeholder="검토 의견, 시사점, 담당 부서 공유 메모를 기록하세요..."
                    className="w-full rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex justify-end">
                    <Button variant="secondary" size="xs" onClick={handleSaveMemo} disabled={savingNote}>
                      <Save size={12} />
                      <span>{savingNote ? '저장 중...' : isBookmarked ? '검토 메모 업데이트' : '자료 저장 및 메모 기록'}</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* TF-IDF 기반 유사 · 연관 정책 Top 5 추천 */}
              {relatedPolicies.length > 0 && (
                <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
                    <Compass size={13} className="text-[var(--accent)]" />
                    <span>유사 · 연관 정책 추천 Top {relatedPolicies.length}</span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {relatedPolicies.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => onOpenPolicyById && onOpenPolicyById(rel.id)}
                        className="flex w-full items-center justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-border)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                            {rel.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                            <span>{rel.source_name}</span>
                            <span>· {rel.region}</span>
                            {rel.shared_keywords?.slice(0, 3).map((k) => (
                              <span key={k} className="text-[var(--accent)]">#{k}</span>
                            ))}
                          </div>
                        </div>
                        <Badge variant="neutral" size="xs" className="shrink-0 tabular-nums">
                          유사 {Math.round(rel.similarity)}%
                        </Badge>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 키워드 */}
              {keywords.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  {keywords.map((kw, idx) => (
                    <span
                      key={idx}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-secondary)]"
                    >
                      #{kw}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 하단 고정 액션 바 */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] bg-[var(--bg-canvas)] px-5 py-3.5 sm:px-6">
            <span className="text-[11.5px] text-[var(--text-muted)]">
              발행 기관 공식 원문 기준 참고 자료
            </span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleCopyLink}>
                <Link2 size={13} />
                <span>링크 복사</span>
              </Button>
              <a
                href={primaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[9px] bg-[var(--accent)] px-3.5 text-[12.5px] font-semibold text-white shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <span>원문 보기</span>
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </>
      )}
    </AppSheet>
  );
}
