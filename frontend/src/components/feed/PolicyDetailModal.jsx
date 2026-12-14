import React from 'react';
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
} from 'lucide-react';
import { AppSheet } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Badge, CategoryBadge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import {
  getCategoryLabel,
  getCategoryColorVar,
  DOC_TYPE_LABEL,
} from '../../constants/categories';
import { cn } from '../../lib/cn';

export default function PolicyDetailModal({
  policy,
  onClose,
  isBookmarked,
  onToggleBookmark,
  onNotify,
}) {
  const handleCopyLink = async () => {
    if (!policy?.url) return;
    try {
      await navigator.clipboard.writeText(policy.url);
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
            </div>

            <div className="flex shrink-0 items-center gap-1">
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

              {/* 본문 */}
              {cleanedBody && (
                <div className="whitespace-pre-wrap text-[14.5px] leading-[1.82] text-[var(--text-secondary)] text-pretty-ko">
                  {cleanedBody}
                </div>
              )}

              {/* 첨부파일 카드 */}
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
                        공식 기관 배포 첨부문서
                      </div>
                    </div>
                  </div>
                  <Download size={15} className="shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent)]" />
                </a>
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
                href={policy.url}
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
