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
import ArcGauge from '../hud/ArcGauge';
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

/**
 * Tactical Dossier Sheet (정책 상세 열람)
 * - 4-아이콘 세그먼트 탭(브리핑/본문 · 첨부 원문 · 연관/교차 · 실무 메모)으로 텍스트 압박 분산
 * - 상단 0~100 영향도 원형 아크 게이지 + v3.5 원문·첨부 단건 보강 + 2-Surface 고가독성 본문
 */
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
  const [dossierTab, setDossierTab] = useState('brief'); // 'brief' | 'attachment' | 'related' | 'memo'
  const [relatedState, setRelatedState] = useState({ docId: null, items: [] });
  const [noteDraft, setNoteDraft] = useState(null);
  const [savingNote, setSavingNote] = useState(false);
  const [aiWorking, setAiWorking] = useState(false);
  const [fetchingFulltext, setFetchingFulltext] = useState(false);

  const hasAttachmentText = Boolean(policy?.attachment_text && policy.attachment_text.trim().length >= 30);

  const [prevPolicyId, setPrevPolicyId] = useState(policy?.id || null);
  if ((policy?.id || null) !== prevPolicyId) {
    setPrevPolicyId(policy?.id || null);
    const preferAttachment =
      hasAttachmentText && (policy?.content_status === 'stub' || (policy?.content || '').length < 220);
    setDossierTab(preferAttachment ? 'attachment' : 'brief');
  }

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
      const endpoint =
        kind === 'translate' ? `/api/ai/translate/${policy.id}` : `/api/ai/summarize/${policy.id}`;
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
          kind === 'translate'
            ? '로컬 AI 한국어 번역을 저장했습니다.'
            : '로컬 AI 4요소 정책 요약을 반영했습니다.',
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
  const impactScore =
    typeof policy?.impact_score === 'number'
      ? policy.impact_score
      : policy?.impact_level === 'HIGH'
        ? 84
        : 55;

  const hasAttachment = Boolean(policy?.attachment_url || policy?.attachment_text);
  const relatedCount =
    relatedPolicies.length + (Array.isArray(policy?.related_story_docs) ? policy.related_story_docs.length : 0);

  return (
    <AppSheet
      open={Boolean(policy)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      ariaLabel="정책 도시에 열람"
    >
      {policy && (
        <>
          {/* 상단 HUD 헤더 */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-void)]/75 px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Badge variant={isMinistry ? 'accent' : isGlobal ? 'signal' : 'neutral'} size="xs">
                {isGlobal ? <Globe2 size={10.5} /> : <Building2 size={10.5} />}
                <span className="truncate max-w-[150px]">{policy.source_name}</span>
              </Badge>
              {policy.category && (
                <CategoryBadge
                  label={getCategoryLabel(policy.category)}
                  colorVar={getCategoryColorVar(policy.category)}
                />
              )}
              <Badge variant="outline" size="xs">
                {DOC_TYPE_LABEL[policy.doc_type || 'press'] || '보도자료'}
              </Badge>
              <Badge variant={statusMeta.variant} size="xs">
                {policy.content_status === 'full' && <FileCheck2 size={10} />}
                <span>
                  {hasAttachmentText && policy.content_status === 'full'
                    ? '원문·첨부 전문'
                    : statusMeta.label}
                </span>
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
                    <RefreshCw
                      size={14.5}
                      className={fetchingFulltext ? 'icon-spin text-[var(--accent)]' : undefined}
                    />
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
                  <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} />
                </Button>
              </AppTooltip>
              <AppTooltip content="원문 링크 복사">
                <Button variant="ghost" size="iconSm" onClick={handleCopyLink} aria-label="링크 복사">
                  <Link2 size={15} />
                </Button>
              </AppTooltip>
              {primaryUrl && (
                <AppTooltip content="원문 열기">
                  <a
                    href={primaryUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="원문 보기"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    <ExternalLink size={15} />
                  </a>
                </AppTooltip>
              )}
              <AppTooltip content="닫기" shortcut="ESC">
                <Button variant="ghost" size="iconSm" onClick={onClose} aria-label="닫기">
                  <X size={16} />
                </Button>
              </AppTooltip>
            </div>
          </div>

          {/* 4-아이콘 도시에 세그먼트 바 */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-4 py-2 sm:px-5">
            <div className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-void)]/60 p-0.5">
              {[
                { id: 'brief', label: '브리핑', icon: FileText },
                ...(hasAttachment ? [{ id: 'attachment', label: '첨부', icon: Paperclip }] : []),
                { id: 'related', label: `연관 ${relatedCount}`, icon: Compass },
                ...(onSaveWorkspaceNote ? [{ id: 'memo', label: '메모', icon: StickyNote }] : []),
              ].map((t) => {
                const Icon = t.icon;
                const active = dossierTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDossierTab(t.id)}
                    className={cn(
                      'inline-flex h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[11.5px] font-medium transition-colors',
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                    )}
                  >
                    <Icon size={12} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {canUseLocalAi && (
              <div className="flex items-center gap-1">
                {policy.lang !== 'ko' && (
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={aiWorking}
                    onClick={() => handleLocalAiAction('translate')}
                  >
                    <Languages size={11.5} />
                    <span>번역</span>
                  </Button>
                )}
                <Button
                  variant="active"
                  size="xs"
                  disabled={aiWorking}
                  onClick={() => handleLocalAiAction('summarize')}
                >
                  <Bot size={11.5} />
                  <span>{aiWorking ? 'AI...' : 'AI 요약'}</span>
                </Button>
              </div>
            )}
          </div>

          {/* 본문 스크롤 (2-Surface 고가독성 리딩 영역) */}
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7">
            <div className="mx-auto flex max-w-[66ch] flex-col gap-5">
              {/* 공통 제목 + 영향도 아크 */}
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {policy.published_at && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} />
                        {new Date(policy.published_at).toLocaleString('ko-KR', {
                          year: 'numeric',
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                    {policy.department && <span className="font-sans">{policy.department}</span>}
                  </div>
                  <h2 className="mt-1.5 text-[19px] sm:text-[21px] font-extrabold leading-[1.38] tracking-[-0.025em] text-[var(--text-primary)] text-balance-ko">
                    {policy.translated_title || policy.title}
                  </h2>
                  {policy.lang !== 'ko' && policy.translated_title && (
                    <div className="mt-1.5 text-[12px] text-[var(--text-muted)]">{policy.title}</div>
                  )}
                </div>
                <ArcGauge
                  value={impactScore}
                  max={100}
                  label="IMPACT"
                  icon={Sparkles}
                  color={impactScore >= 72 ? 'var(--status-alert)' : 'var(--accent)'}
                  size={44}
                  className="shrink-0"
                />
              </div>

              {/* 탭 1: 브리핑 & 본문 */}
              {dossierTab === 'brief' && (
                <>
                  {(policy.school_level || policy.target_audience || policy.budget_text || policy.deadline_date) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {policy.school_level && policy.school_level !== '전체' && (
                        <Badge variant="neutral" size="xs">
                          <GraduationCap size={11} />
                          <span>{policy.school_level}</span>
                        </Badge>
                      )}
                      {policy.target_audience && (
                        <Badge variant="outline" size="xs">
                          <Users size={11} />
                          <span>{policy.target_audience}</span>
                        </Badge>
                      )}
                      {policy.budget_text && (
                        <Badge variant="accent" size="xs" className="font-mono">
                          예산 {policy.budget_text}
                        </Badge>
                      )}
                      {policy.deadline_date && (
                        <Badge variant="alert" size="xs" className="font-mono">
                          기준일 {policy.deadline_date}
                        </Badge>
                      )}
                    </div>
                  )}

                  {summaryLines.length > 0 && (
                    <div className="rounded-[12px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4 flex flex-col gap-2">
                      <div className="inline-flex items-center gap-1.5 hud-mono-label text-[var(--accent)]">
                        <Sparkles size={11.5} />
                        <span>POLICY PULSE SUMMARY</span>
                      </div>
                      <ul className="flex flex-col gap-1.5">
                        {summaryLines.map((line, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 text-[13.5px] leading-[1.68] text-[var(--text-primary)] text-pretty-ko"
                          >
                            <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {cleanedBody && (
                    <div className="whitespace-pre-wrap text-[14.5px] leading-[1.82] text-[var(--text-secondary)] text-pretty-ko">
                      {cleanedBody}
                    </div>
                  )}

                  {(policy.content_status === 'stub' || policy.content_status === 'failed') &&
                    !hasAttachmentText &&
                    !IS_STATIC_MODE && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
                        <span>현재 요약·안내문만 저장되어 있습니다. 원문 페이지와 첨부 공문서를 다시 조회할 수 있습니다.</span>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={handleFetchFulltext}
                          disabled={fetchingFulltext}
                        >
                          <RefreshCw size={12} className={fetchingFulltext ? 'icon-spin' : undefined} />
                          <span>{fetchingFulltext ? '가져오는 중' : '원문 다시 가져오기'}</span>
                        </Button>
                      </div>
                    )}

                  {keywords.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                      {keywords.map((kw, idx) => (
                        <span
                          key={idx}
                          className="rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)]"
                        >
                          #{kw}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* 탭 2: 첨부 공문서 */}
              {dossierTab === 'attachment' && (
                <div className="flex flex-col gap-3">
                  {policy.attachment_url && (
                    <a
                      href={policy.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-[11px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/45 px-4 py-3 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Paperclip size={15} className="text-[var(--accent)] shrink-0" />
                        <span className="truncate">{policy.attachment_name || '첨부 파일 내려받기'}</span>
                      </span>
                      <Download size={15} className="shrink-0 text-[var(--accent)]" />
                    </a>
                  )}
                  {policy.attachment_text ? (
                    <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 whitespace-pre-wrap text-[13.5px] leading-[1.78] text-[var(--text-secondary)]">
                      {policy.attachment_text}
                    </div>
                  ) : (
                    <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
                      추출된 첨부 본문이 없습니다. 상단 링크로 원본 공문서를 내려받으세요.
                    </div>
                  )}
                </div>
              )}

              {/* 탭 3: 연관 & 교차 보도 */}
              {dossierTab === 'related' && (
                <div className="flex flex-col gap-4">
                  {Array.isArray(policy.related_story_docs) && policy.related_story_docs.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <span className="inline-flex items-center gap-1.5 hud-mono-label text-[var(--accent)]">
                        <Layers size={11.5} />
                        <span>CROSS-SOURCE COVERAGE ({policy.related_story_docs.length})</span>
                      </span>
                      {policy.related_story_docs.map((peer) => (
                        <button
                          key={peer.id}
                          type="button"
                          onClick={() => onOpenPolicyById && onOpenPolicyById(peer.id)}
                          className="hud-row flex w-full items-center justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left"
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
                  )}

                  <div className="flex flex-col gap-2">
                    <span className="inline-flex items-center gap-1.5 hud-mono-label text-[var(--signal)]">
                      <Compass size={11.5} />
                      <span>SIMILAR DOSSIERS ({relatedPolicies.length})</span>
                    </span>
                    {relatedPolicies.length === 0 ? (
                      <div className="py-8 text-center text-[12.5px] text-[var(--text-muted)]">
                        연관 추천 정책이 없습니다.
                      </div>
                    ) : (
                      relatedPolicies.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          onClick={() => onOpenPolicyById && onOpenPolicyById(rel.id)}
                          className="hud-row flex w-full items-center justify-between gap-3 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                              {rel.title}
                            </div>
                            <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
                              {rel.source_name} · {rel.region}
                            </div>
                          </div>
                          <Badge variant="accent" size="xs" className="shrink-0 font-mono">
                            {Math.round(rel.similarity)}%
                          </Badge>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* 탭 4: 실무 검토 메모 */}
              {dossierTab === 'memo' && onSaveWorkspaceNote && (
                <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="hud-mono-label text-[var(--accent)]">WORKSPACE DOSSIER NOTE</span>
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
                    rows={5}
                    placeholder="검토 의견, 시사점, 담당 부서 공유 메모를 기록하세요..."
                    className="w-full rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex justify-end">
                    <Button variant="primary" size="sm" onClick={handleSaveMemo} disabled={savingNote}>
                      <Save size={13} />
                      <span>{savingNote ? '저장 중...' : '저장'}</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </AppSheet>
  );
}
