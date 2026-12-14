import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  List,
  Compass,
  FileText,
  RefreshCw,
  Sun,
  Moon,
  RotateCcw,
  ArrowRight,
  Bookmark,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { POLICY_CATEGORY_OPTIONS, getCategoryLabel } from '../../constants/categories';
import { cn } from '../../lib/cn';

/**
 * 글로벌 ⌘K / Ctrl+K 커맨드 팔레트 (Base UI Dialog 기반 · 키보드 화살표 완전 탐색)
 */
export default function CommandPalette({
  open,
  onOpenChange,
  documents = [],
  theme,
  onToggleTheme,
  onNavigateView,
  onSelectCategory,
  onApplySearch,
  onOpenPolicy,
  onOpenCollect,
  onResetFilters,
  onToggleBookmarks,
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  const handleOpenChange = (nextOpen) => {
    if (!nextOpen) {
      setQuery('');
      setActiveIndex(0);
    }
    onOpenChange(nextOpen);
  };

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = [];

    // 1. 검색어 즉시 필터링 액션
    if (q) {
      result.push({
        id: 'apply-search',
        group: '아카이브 검색',
        label: `'${query.trim()}' 전체 정책에서 검색`,
        sub: '정책 목록으로 이동하여 검색 적용',
        icon: Search,
        run: () => onApplySearch(query.trim()),
      });
    }

    // 2. 문서 매칭 (최대 5건)
    if (q && documents.length > 0) {
      const matchedDocs = documents
        .filter((d) =>
          [d.translated_title, d.title, d.source_name, d.keywords]
            .filter(Boolean)
            .some((field) => field.toLowerCase().includes(q))
        )
        .slice(0, 5);

      matchedDocs.forEach((doc) => {
        result.push({
          id: `doc-${doc.id}`,
          group: '일치하는 정책 문서',
          label: doc.translated_title || doc.title,
          sub: `${doc.source_name}${doc.category ? ` · ${getCategoryLabel(doc.category)}` : ''}`,
          icon: FileText,
          run: () => onOpenPolicy(doc),
        });
      });
    }

    // 3. 주요 화면 이동 & 액션
    const actions = [
      {
        id: 'nav-feed',
        group: '화면 이동',
        label: '정책 목록 보기',
        sub: '28개 공식 채널 보도자료 · 연구자료 피드',
        keywords: '목록 피드 feed list',
        icon: List,
        run: () => onNavigateView('feed'),
      },
      {
        id: 'nav-trends',
        group: '화면 이동',
        label: '동향 · 지식 연결망 스튜디오',
        sub: '키워드 클라우드 · 연관 주제 그래프 · 추이',
        keywords: '동향 그래프 워드클라우드 trends analytics',
        icon: Compass,
        run: () => onNavigateView('trends'),
      },
      {
        id: 'nav-reports',
        group: '화면 이동',
        label: '공문서 동향 보고서',
        sub: '테마별 개조식 보고서 작성 및 A4 인쇄',
        keywords: '보고서 리포트 인쇄 reports',
        icon: FileText,
        run: () => onNavigateView('reports'),
      },
      {
        id: 'act-collect',
        group: '빠른 실행',
        label: '자료 수집 제어 센터 열기',
        sub: '실시간 수집 실행 · 자동 수집 주기 설정',
        keywords: '수집 동기화 업데이트 collect sync',
        icon: RefreshCw,
        run: () => onOpenCollect(),
      },
      {
        id: 'act-bookmarks',
        group: '빠른 실행',
        label: '저장한 자료 모아보기',
        sub: '북마크한 정책만 필터링',
        keywords: '북마크 저장 스크랩 bookmark',
        icon: Bookmark,
        run: () => onToggleBookmarks(),
      },
      {
        id: 'act-theme',
        group: '빠른 실행',
        label: theme === 'dark' ? '밝은 화면(라이트 모드)으로 전환' : '어두운 화면(다크 모드)으로 전환',
        sub: '화면 테마 즉시 전환',
        keywords: '다크 라이트 테마 theme dark light',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => onToggleTheme(),
      },
      {
        id: 'act-reset',
        group: '빠른 실행',
        label: '모든 검색어 · 필터 초기화',
        sub: '전체 분야·지역·기간으로 복귀',
        keywords: '초기화 리셋 reset',
        icon: RotateCcw,
        run: () => onResetFilters(),
      },
    ];

    actions.forEach((act) => {
      if (
        !q ||
        act.label.toLowerCase().includes(q) ||
        act.sub.toLowerCase().includes(q) ||
        act.keywords.includes(q)
      ) {
        result.push(act);
      }
    });

    // 4. 12대 교육정책 분야 빠른 필터
    POLICY_CATEGORY_OPTIONS.filter((c) => c.value !== '전체').forEach((cat) => {
      if (!q || cat.label.toLowerCase().includes(q) || cat.value.toLowerCase().includes(q)) {
        result.push({
          id: `cat-${cat.value}`,
          group: '분야별 빠른 필터',
          label: `${cat.label} 정책 보기`,
          sub: cat.value,
          colorVar: cat.colorVar,
          icon: ArrowRight,
          run: () => onSelectCategory(cat.value),
        });
      }
    });

    return result;
  }, [
    query,
    documents,
    theme,
    onApplySearch,
    onOpenPolicy,
    onNavigateView,
    onOpenCollect,
    onToggleBookmarks,
    onToggleTheme,
    onResetFilters,
    onSelectCategory,
  ]);

  const safeIndex = Math.min(activeIndex, Math.max(0, items.length - 1));

  const executeItem = (item) => {
    if (!item) return;
    handleOpenChange(false);
    item.run();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(items[safeIndex]);
    }
  };

  // 그룹별 묶기 (원본 인덱스 보존)
  const grouped = useMemo(() => {
    const map = new Map();
    items.forEach((item, idx) => {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group).push({ ...item, flatIndex: idx });
    });
    return Array.from(map.entries());
  }, [items]);

  return (
    <AppDialog
      open={open}
      onOpenChange={handleOpenChange}
      maxWidthClass="max-w-[580px]"
      ariaLabel="빠른 검색 및 명령 팔레트"
    >
      <div className="flex items-center gap-2.5 border-b border-[var(--border-default)] px-4 h-13">
        <Search size={16} className="shrink-0 text-[var(--accent)]" />
        <input
          ref={inputRef}
          type="text"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="정책 제목, 기관, 분야 검색 또는 명령 실행..."
          className="w-full min-w-0 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="검색어 지우기"
          >
            <X size={13} />
          </button>
        )}
        <kbd className="hidden sm:inline-flex items-center rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--text-muted)]">
          ESC
        </kbd>
      </div>

      <div className="max-h-[380px] overflow-y-auto p-2">
        {grouped.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
            일치하는 정책이나 명령이 없습니다.
          </div>
        ) : (
          grouped.map(([groupName, groupItems]) => (
            <div key={groupName} className="mb-2 last:mb-0">
              <div className="px-2.5 py-1.5 text-[11px] font-bold tracking-[0.01em] text-[var(--text-muted)]">
                {groupName}
              </div>
              <div className="flex flex-col gap-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.flatIndex === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(item.flatIndex)}
                      onClick={() => executeItem(item)}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors',
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.colorVar ? (
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.colorVar }}
                          />
                        ) : (
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]',
                              isActive
                                ? 'bg-[var(--accent)] text-white'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                            )}
                          >
                            <Icon size={14} />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold">{item.label}</div>
                          {item.sub && (
                            <div
                              className={cn(
                                'truncate text-[11.5px]',
                                isActive ? 'opacity-80' : 'text-[var(--text-muted)]'
                              )}
                            >
                              {item.sub}
                            </div>
                          )}
                        </div>
                      </div>
                      {isActive && (
                        <CornerDownLeft size={13} className="shrink-0 opacity-75" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1 font-mono text-[10px]">
              ↑↓
            </kbd>
            이동
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1 font-mono text-[10px]">
              Enter
            </kbd>
            실행
          </span>
        </div>
        <span>K-EPASS 빠른 명령</span>
      </div>
    </AppDialog>
  );
}
