import React from 'react';
import {
  Bookmark,
  ExternalLink,
  Maximize2,
  Paperclip,
  Calendar,
  GraduationCap,
  Users,
  Sparkles,
  FileText,
} from 'lucide-react';
import ArcGauge from '../hud/ArcGauge';
import { Badge, CategoryBadge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { AppTooltip } from '../ui/Tooltip';
import {
  DOC_TYPE_LABEL,
  getCategoryLabel,
  getCategoryColorVar,
} from '../../constants/categories';
import { cn } from '../../lib/cn';

/**
 * 데스크톱 정책 피드 우측 실시간 인라인 도시에 프리뷰 패널
 * - 행 클릭 또는 ↑/↓ 탐색 시 모달 없이 즉시 핵심 요약·영향도·메타 확인
 */
export default function PolicyPreviewPane({
  doc,
  isBookmarked = false,
  onToggleBookmark,
  onOpenFullDetail,
  onSearchKeyword,
}) {
  if (!doc) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-dim)]">
          <FileText size={20} />
        </div>
        <div className="hud-mono-label text-[var(--text-muted)]">SELECT DOSSIER</div>
        <p className="text-[12px] text-[var(--text-dim)]">
          좌측 정책 행을 선택하거나 ↑↓ 키로 탐색하세요
        </p>
      </div>
    );
  }

  const displayTitle = doc.translated_title || doc.title;
  const summaryLines = (doc.summary_3lines || '')
    .split('\n')
    .map((line) =>
      line
        .replace(/^[-*•\d.]+\s*/, '')
        .replace(/^\[원문\s*발췌\]\s*/, '')
        .trim()
    )
    .filter(Boolean);

  const keywords = (doc.keywords || '')
    .split(',')
    .map((k) => k.trim().replace(/^#/, ''))
    .filter((k) => k && k.length >= 2)
    .slice(0, 6);

  const score =
    typeof doc.impact_score === 'number'
      ? doc.impact_score
      : doc.impact_level === 'HIGH'
        ? 84
        : doc.impact_level === 'LOW'
          ? 32
          : 56;

  const rawWebBody = (doc.translated_content || doc.content || '').replace(/\s+/g, ' ').trim();
  const previewBody = (
    rawWebBody.length >= 40 ? rawWebBody : (doc.attachment_text || rawWebBody).replace(/\s+/g, ' ').trim()
  ).slice(0, 520);
  const primaryUrl =
    doc.canonical_url && !doc.canonical_url.includes('news.google.com')
      ? doc.canonical_url
      : doc.url || '';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* 상단 텔레메트리 바 */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {doc.category && (
            <CategoryBadge
              label={getCategoryLabel(doc.category)}
              colorVar={getCategoryColorVar(doc.category)}
            />
          )}
          <Badge variant="outline" size="xs">
            {DOC_TYPE_LABEL[doc.doc_type || 'press'] || '보도자료'}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <AppTooltip content={isBookmarked ? '저장 해제' : '자료 저장'}>
            <Button
              variant={isBookmarked ? 'active' : 'ghost'}
              size="iconXs"
              onClick={() => onToggleBookmark && onToggleBookmark(doc)}
              aria-label={isBookmarked ? '저장 해제' : '자료 저장'}
            >
              <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
            </Button>
          </AppTooltip>
          <AppTooltip content="전체 도시에 열기 (Enter)">
            <Button
              variant="ghost"
              size="iconXs"
              onClick={() => onOpenFullDetail && onOpenFullDetail(doc)}
              aria-label="전체 상세 열기"
            >
              <Maximize2 size={13.5} />
            </Button>
          </AppTooltip>
          {primaryUrl && (
            <AppTooltip content="원문 링크">
              <a
                href={primaryUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="원문 보기"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]"
              >
                <ExternalLink size={13.5} />
              </a>
            </AppTooltip>
          )}
        </div>
      </div>

      {/* 본문 스크롤 */}
      <div className="flex-1 overflow-y-auto px-4.5 py-4 flex flex-col gap-4">
        {/* 제목 + 영향도 아크 */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
              <span className="font-sans font-semibold text-[var(--accent)]">
                {doc.source_name}
              </span>
              {doc.published_at && (
                <span>
                  ·{' '}
                  {new Date(doc.published_at).toLocaleDateString('ko-KR', {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                  })}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-[16px] font-bold leading-[1.42] tracking-[-0.02em] text-[var(--text-primary)] text-balance-ko">
              {displayTitle}
            </h2>
          </div>

          <ArcGauge
            value={score}
            max={100}
            label="IMPACT"
            icon={Sparkles}
            color={score >= 72 ? 'var(--status-alert)' : 'var(--accent)'}
            size={42}
            className="shrink-0 !py-1.5 !px-2"
          />
        </div>

        {/* 구조화 메타 아이콘 칩 */}
        {(doc.school_level || doc.target_audience || doc.budget_text || doc.deadline_date) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {doc.school_level && doc.school_level !== '전체' && (
              <Badge variant="neutral" size="xs">
                <GraduationCap size={11} />
                <span>{doc.school_level}</span>
              </Badge>
            )}
            {doc.target_audience && (
              <Badge variant="outline" size="xs">
                <Users size={11} />
                <span>{doc.target_audience}</span>
              </Badge>
            )}
            {doc.budget_text && (
              <Badge variant="accent" size="xs" className="font-mono">
                {doc.budget_text}
              </Badge>
            )}
            {doc.deadline_date && (
              <Badge variant="alert" size="xs" className="font-mono">
                <Calendar size={10} />
                <span>{doc.deadline_date}</span>
              </Badge>
            )}
          </div>
        )}

        {/* 핵심 펄스 요약 */}
        {summaryLines.length > 0 && (
          <div className="rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/55 p-3.5 flex flex-col gap-2">
            <div className="inline-flex items-center gap-1.5 hud-mono-label text-[var(--accent)]">
              <Sparkles size={11} />
              <span>PULSE BRIEF</span>
            </div>
            <ul className="flex flex-col gap-1.5">
              {summaryLines.slice(0, 4).map((line, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-[12.5px] leading-[1.6] text-[var(--text-primary)] text-pretty-ko"
                >
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 본문 발췌 */}
        {previewBody && (
          <p className="text-[13px] leading-[1.72] text-[var(--text-secondary)] text-pretty-ko">
            {previewBody}
            {previewBody.length >= 520 ? '…' : ''}
          </p>
        )}

        {/* 첨부파일 링크 */}
        {doc.attachment_url && (
          <a
            href={doc.attachment_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
          >
            <span className="flex items-center gap-2 truncate">
              <Paperclip size={13} className="shrink-0 text-[var(--accent)]" />
              <span className="truncate font-medium">{doc.attachment_name || '첨부 공문서'}</span>
            </span>
            <ExternalLink size={12} className="shrink-0 opacity-70" />
          </a>
        )}

        {/* 키워드 칩 */}
        {keywords.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {keywords.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => onSearchKeyword && onSearchKeyword(kw)}
                className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
              >
                #{kw}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 하단 1-클릭 상세 전개 바 */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-void)]/50 px-4 py-2.5">
        <span className="font-mono text-[10px] text-[var(--text-dim)]">
          ID #{doc.id}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onOpenFullDetail && onOpenFullDetail(doc)}
          >
            <span>전체 도시에 · 메모</span>
          </Button>
          {primaryUrl && (
            <a
              href={primaryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--accent)] px-2.5 text-[11.5px] font-semibold text-[var(--text-inverse)] transition-colors hover:bg-[var(--accent-hover)]'
              )}
            >
              <span>원문</span>
              <ExternalLink size={11.5} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
