import React from 'react';
import { Paperclip, Bookmark, FileCheck2, Sparkles, Layers } from 'lucide-react';
import { AppTooltip } from '../ui/Tooltip';
import { getCategoryLabel, getCategoryColorVar } from '../../constants/categories';
import { getCategoryIcon, shortenSourceName } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

function renderHighlightedTitle(text, snippet) {
  if (!snippet || !snippet.includes('<mark>')) return text;
  const match = snippet.match(/<mark>(.*?)<\/mark>/);
  if (!match || !match[1]) return text;
  const term = match[1];
  const idx = text.toLowerCase().indexOf(term.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-[3px] bg-[var(--accent-soft)] px-0.5 text-[var(--accent)]">
        {text.slice(idx, idx + term.length)}
      </mark>
      {text.slice(idx + term.length)}
    </>
  );
}

function formatCompactTime(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const d = new Date(dateStr);
  const diffSec = Math.floor((now - d) / 1000);
  if (diffSec < 60 && diffSec >= 0) return 'NOW';
  if (diffSec < 3600 && diffSec >= 0) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400 && diffSec >= 0) return `${Math.floor(diffSec / 3600)}h`;
  return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 초압축 텔레메트리 정책 행 (Option A Tactical Minimal HUD)
 * - 기존 카드 1장(6개 배지 + 2줄 스니펫 + 4개 칩) → 52px 단일 스캔 행으로 텍스트 70% 감축
 * - 좌측 3px 영향도 바 + 분야 아이콘 + 기관 약어 + 1줄 제목 + 첨부/스토리/시간/북마크 아이콘
 */
export default function PolicyCard({
  doc,
  isSelected = false,
  isBookmarked = false,
  onSelect,
  onOpenDetail,
  onToggleBookmark,
}) {
  const displayTitle = doc.translated_title || doc.title;
  const isHigh = doc.impact_level === 'HIGH';
  const isGlobal =
    Boolean(doc.lang && doc.lang !== 'ko') ||
    (doc.region || '').startsWith('해외') ||
    (doc.region || '').startsWith('국제기구');

  const catColor = getCategoryColorVar(doc.category);
  const stripeColor = isHigh
    ? 'var(--status-alert)'
    : isGlobal
      ? 'var(--signal)'
      : catColor;

  return (
    <article
      role="option"
      aria-selected={isSelected}
      data-active={isSelected ? 'true' : undefined}
      onClick={() => (onSelect ? onSelect(doc) : onOpenDetail ? onOpenDetail(doc) : undefined)}
      onDoubleClick={() => {
        if (onOpenDetail) onOpenDetail(doc);
      }}
      className={cn(
        'hud-row group relative flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 cursor-pointer select-none',
        isSelected
          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 hover:border-[var(--border-strong)]'
      )}
    >
      {/* 좌측 3px 시맨틱 영향도 스트라이프 */}
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-y-2 left-0 w-[2.5px] rounded-r-full transition-opacity',
          isHigh ? 'opacity-100' : 'opacity-65 group-hover:opacity-100'
        )}
        style={{ backgroundColor: stripeColor }}
      />

      {/* 분야 아이콘 뱃지 */}
      <AppTooltip content={getCategoryLabel(doc.category) || '정책'} side="right">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
          style={{ color: catColor }}
        >
          {React.createElement(getCategoryIcon(doc.category), { size: 13.5 })}
        </span>
      </AppTooltip>

      {/* 중앙: 기관 약어 + 제목 1줄 */}
      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {isHigh && (
            <Sparkles size={11} className="shrink-0 text-[var(--status-alert)]" aria-label="주요 정책" />
          )}
          <span className="truncate text-[13px] font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)]">
            {renderHighlightedTitle(displayTitle, doc.search_snippet)}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <span
            className={cn(
              'truncate max-w-[140px] font-medium',
              isGlobal ? 'text-[var(--signal)]' : 'text-[var(--text-secondary)]'
            )}
          >
            {shortenSourceName(doc.source_name)}
          </span>
          {doc.budget_text && (
            <span className="hidden sm:inline font-mono text-[10px] text-[var(--accent)] tabular-nums">
              {doc.budget_text}
            </span>
          )}
          {doc.story_peer_count > 0 && (
            <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[var(--accent)] tabular-nums">
              <Layers size={10} />+{doc.story_peer_count}
            </span>
          )}
        </div>
      </div>

      {/* 우측 마이크로 메타 아이콘 & 타임스탬프 */}
      <div className="flex shrink-0 items-center gap-1.5">
        {doc.attachment_url && (
          <AppTooltip content={doc.attachment_parse_status === 'parsed' ? '첨부 본문 추출됨' : '첨부 공문서'}>
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
              {doc.attachment_parse_status === 'parsed' ? (
                <FileCheck2 size={12} className="text-[var(--status-ok)]" />
              ) : (
                <Paperclip size={11.5} />
              )}
            </span>
          </AppTooltip>
        )}

        <span className="w-10 text-right font-mono text-[10.5px] font-medium text-[var(--text-muted)] tabular-nums">
          {formatCompactTime(doc.published_at)}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onToggleBookmark) onToggleBookmark(doc);
          }}
          aria-label={isBookmarked ? '저장 해제' : '자료 저장'}
          className={cn(
            'inline-flex h-6.5 w-6.5 items-center justify-center rounded-[6px] transition-colors',
            isBookmarked
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-dim)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]'
          )}
        >
          <Bookmark size={13} fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
}
