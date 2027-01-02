import React from 'react';
import { Paperclip, Bookmark, Globe2, Building2, Sparkles, Layers, FileCheck2 } from 'lucide-react';
import { Badge, CategoryBadge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import {
  DOC_TYPE_LABEL,
  getCategoryLabel,
  getCategoryColorVar,
} from '../../constants/categories';
import { cn } from '../../lib/cn';

/** FTS5 <mark>...</mark> 스니펫을 XSS 안전하게 React 노드로 렌더링합니다. */
function renderHighlightedSnippet(snippet) {
  if (!snippet) return null;
  const parts = String(snippet).split(/(<mark>.*?<\/mark>)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('<mark>') && part.endsWith('</mark>')) {
      return (
        <mark
          key={idx}
          className="rounded-[3px] bg-[var(--accent-soft)] px-0.5 font-semibold text-[var(--accent)]"
        >
          {part.slice(6, -7)}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function stripBoilerplatePreview(text, title) {
  if (!text) return '';
  let cleaned = text
    .replace(/직장어린이집\s*설치의무\s*미이행\s*사업장\s*명단공표/g, '')
    .replace(/위반사실의\s*공표\(영유아보육법\s*제?\d+조의?\d*\)/g, '')
    .replace(/\[[^\]]*보도자료[^\]]*\]/g, '')
    .replace(/관내\s*학생\s*및\s*학부모,\s*교원을\s*대상으로\s*지원을\s*강화합니다\.?/g, '')
    .replace(/관련\s*주요\s*추진\s*세부\s*내용입니다\.?/g, '')
    .replace(
      /[^\n.]{0,45}공식\s*(?:웹사이트|홈페이지|홍보관|보도자료실)[^\n.]*(?:열람하실|확인하실|제공합니다|게시물입니다|보도자료입니다|공문서입니다)[^\n.]*\.?/g,
      ''
    )
    .replace(/\(본문\s*미수집[^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (title && cleaned.startsWith(title.trim())) {
    cleaned = cleaned.slice(title.trim().length).trim();
  }
  return cleaned;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const published = new Date(dateStr);
  const diffSec = Math.floor((now - published) / 1000);
  if (diffSec < 60 && diffSec >= 0) return '방금 전';
  if (diffSec < 3600 && diffSec >= 0) return `${Math.floor(diffSec / 60)}분 전`;
  if (diffSec < 86400 && diffSec >= 0) return `${Math.floor(diffSec / 3600)}시간 전`;
  return published.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

function detectFileExt(name, url) {
  const target = `${name || ''} ${url || ''}`.toLowerCase();
  if (target.includes('.hwpx')) return 'HWPX';
  if (target.includes('.hwp')) return 'HWP';
  if (target.includes('.pdf')) return 'PDF';
  if (target.includes('.xlsx') || target.includes('.xls')) return 'XLS';
  if (target.includes('.zip')) return 'ZIP';
  return '첨부';
}

export default function PolicyCard({
  doc,
  isBookmarked,
  onToggleBookmark,
  onOpenDetail,
  onSearchKeyword,
}) {
  const displayTitle = doc.translated_title || doc.title;
  const rawBody = doc.translated_content || doc.content;
  const cleanedWebPreview = stripBoilerplatePreview(rawBody, displayTitle);
  const previewText =
    cleanedWebPreview.length >= 25
      ? cleanedWebPreview
      : stripBoilerplatePreview(doc.attachment_text || '', displayTitle);

  const keywords = doc.keywords
    ? doc.keywords
        .split(',')
        .map((k) => k.trim().replace(/^#/, ''))
        .filter((k) => k && k.length >= 2)
        .slice(0, 4)
    : [];

  const isMinistry = Boolean(doc.source_name && doc.source_name.includes('교육부'));
  const isHighImpact = doc.impact_level === 'HIGH';
  const isGlobal =
    Boolean(doc.lang && doc.lang !== 'ko') ||
    (doc.region || '').startsWith('해외') ||
    (doc.region || '').startsWith('국제기구');

  const accentStripeColor = isHighImpact
    ? 'var(--status-alert)'
    : isMinistry
      ? 'var(--accent)'
      : isGlobal
        ? 'var(--cat-global)'
        : 'transparent';

  return (
    <article
      onClick={() => onOpenDetail(doc)}
      className={cn(
        '@container group relative overflow-hidden rounded-[14px] cursor-pointer',
        'border border-[var(--border-default)] bg-[var(--bg-surface)]',
        'px-4 py-4 sm:px-5.5 sm:py-4.5',
        'shadow-[var(--shadow-xs)] [box-shadow:var(--surface-highlight),var(--shadow-xs)]',
        'transition-[border-color,box-shadow,transform,background-color] duration-180',
        'hover:-translate-y-[1px] hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-sm)]'
      )}
    >
      {/* 좌측 시맨틱 액센트 스트라이프 (주요정책 / 교육부 / 해외) */}
      {accentStripeColor !== 'transparent' && (
        <span
          aria-hidden="true"
          className="absolute inset-y-3 left-0 w-[3px] rounded-r-full opacity-85 transition-opacity group-hover:opacity-100"
          style={{ backgroundColor: accentStripeColor }}
        />
      )}

      <div className="flex flex-col gap-2.5">
        {/* 1. 상단 시맨틱 배지 + 날짜 + 북마크 */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* 발행기관 배지 */}
            <Badge variant={isMinistry ? 'accent' : isGlobal ? 'signal' : 'neutral'} size="sm">
              {isGlobal ? (
                <Globe2 size={11} className="shrink-0" />
              ) : isMinistry ? (
                <Building2 size={11} className="shrink-0" />
              ) : null}
              <span>{doc.source_name}</span>
            </Badge>

            {/* 12대 교육정책 분야 OKLCH 컬러 배지 */}
            {doc.category && (
              <CategoryBadge
                label={getCategoryLabel(doc.category)}
                colorVar={getCategoryColorVar(doc.category)}
              />
            )}

            {/* 문서 유형 */}
            <Badge variant="outline" size="sm" className="font-medium">
              {DOC_TYPE_LABEL[doc.doc_type || 'press'] || '보도자료'}
            </Badge>

            {/* 주요 정책(HIGH) 강조 배지 */}
            {isHighImpact && (
              <Badge variant="alert" size="sm">
                <Sparkles size={10.5} className="shrink-0" />
                <span>주요 정책</span>
              </Badge>
            )}

            {/* 예산 / 마감일 / 교차 보도 스토리 배지 */}
            {doc.budget_text && (
              <Badge variant="neutral" size="sm" className="tabular-nums">
                {doc.budget_text}
              </Badge>
            )}
            {doc.story_peer_count > 0 && (
              <Badge variant="outline" size="sm" className="tabular-nums text-[var(--accent)] border-[var(--accent-border)]">
                <Layers size={10.5} className="shrink-0" />
                <span>관련 보도 +{doc.story_peer_count}</span>
              </Badge>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            <span>{formatDate(doc.published_at)}</span>
            <AppTooltip content={isBookmarked ? '저장 해제' : '자료 저장'}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBookmark(doc);
                }}
                aria-label={isBookmarked ? '저장 해제' : '자료 저장'}
                className={cn(
                  'inline-flex h-7 w-7 items-center justify-center rounded-[8px] transition-all active:scale-90',
                  isBookmarked
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-dim)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                )}
              >
                <Bookmark size={14.5} fill={isBookmarked ? 'currentColor' : 'none'} />
              </button>
            </AppTooltip>
          </div>
        </div>

        {/* 2. 제목 */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail(doc);
          }}
          className="text-left text-[16px] sm:text-[16.5px] font-bold leading-[1.46] tracking-[-0.02em] text-[var(--text-primary)] text-balance-ko transition-colors group-hover:text-[var(--accent)]"
        >
          {displayTitle}
        </button>

        {/* 3. FTS5 검색 하이라이트 스니펫 또는 본문 요약 미리보기 */}
        {doc.search_snippet ? (
          <p className="line-clamp-2 text-[13.5px] leading-[1.64] text-[var(--text-secondary)] text-pretty-ko">
            {renderHighlightedSnippet(doc.search_snippet)}
          </p>
        ) : (
          previewText.length > 24 && (
            <p className="line-clamp-2 text-[13.5px] leading-[1.64] text-[var(--text-secondary)] text-pretty-ko">
              {previewText}
            </p>
          )
        )}

        {/* 4. 하단 키워드 칩 & 첨부파일 확장자 배지 */}
        {(keywords.length > 0 || doc.attachment_url) && (
          <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {keywords.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onSearchKeyword) onSearchKeyword(kw);
                  }}
                  className={cn(
                    'rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5',
                    'text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors',
                    'hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]'
                  )}
                >
                  #{kw}
                </button>
              ))}
            </div>

            {doc.attachment_url && (
              <a
                href={doc.attachment_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                title={doc.attachment_name || '첨부파일 다운로드'}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-2 py-0.5',
                  'text-[11.5px] font-semibold text-[var(--text-secondary)] transition-colors',
                  'hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]'
                )}
              >
                {doc.attachment_parse_status === 'parsed' ? (
                  <FileCheck2 size={11.5} className="text-[var(--status-ok)]" />
                ) : (
                  <Paperclip size={11.5} />
                )}
                <span className="font-mono text-[10.5px]">
                  {detectFileExt(doc.attachment_name, doc.attachment_url)}
                </span>
              </a>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
