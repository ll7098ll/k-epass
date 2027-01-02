import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  Radar,
  Activity,
  Map as MapIcon,
  FileText,
  RefreshCw,
  Sun,
  Moon,
  RotateCcw,
  Bookmark,
  CornerDownLeft,
  X,
  Bell,
  Bot,
  Pause,
  Play,
  Globe2,
  GitBranch,
  Calendar,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { POLICY_CATEGORY_OPTIONS, getCategoryLabel } from '../../constants/categories';
import { getCategoryIcon } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

/**
 * 통합 ⌘K 커맨드 오브 — 화면에서 줄인 65% 버튼의 단일 컨트롤 허브
 */
export default function CommandPalette({
  open,
  onOpenChange,
  documents = [],
  theme,
  onToggleTheme,
  calmMode = false,
  onToggleCalm,
  onNavigateView,
  onNavigateIntelLens,
  onSelectCategory,
  onApplySearch,
  onOpenPolicy,
  onOpenCollect,
  onOpenWatch,
  onOpenAi,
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

    if (q) {
      result.push({
        id: 'apply-search',
        group: 'SEARCH',
        label: `'${query.trim()}' 전체 정책 검색`,
        sub: '피드 스트림으로 이동해 FTS5 검색 적용',
        icon: Search,
        run: () => onApplySearch(query.trim()),
      });
    }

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
          group: 'MATCHED DOSSIERS',
          label: doc.translated_title || doc.title,
          sub: `${doc.source_name}${doc.category ? ` · ${getCategoryLabel(doc.category)}` : ''}`,
          icon: FileText,
          run: () => onOpenPolicy(doc),
        });
      });
    }

    const actions = [
      {
        id: 'nav-command',
        group: 'MODULES',
        label: '상황실 관제 허브 (CMD)',
        sub: '60fps 지식 연결망 · 오비탈 텔레메트리',
        keywords: '관제 상황실 레이더 command radar graph home',
        icon: Radar,
        run: () => onNavigateView('command'),
      },
      {
        id: 'nav-feed',
        group: 'MODULES',
        label: '실시간 정책 피드 (FEED)',
        sub: '마스터-디테일 42개 채널 스트림',
        keywords: '목록 피드 feed stream list',
        icon: Activity,
        run: () => onNavigateView('feed'),
      },
      {
        id: 'nav-intel-regions',
        group: 'MODULES',
        label: '전국 16개 시도 전술 지도',
        sub: '시도별 정책 밀도 맵 · 4지역 비교',
        keywords: '지도 지역 시도 히트맵 map regions',
        icon: MapIcon,
        run: () => (onNavigateIntelLens ? onNavigateIntelLens('regions') : onNavigateView('intel')),
      },
      {
        id: 'nav-intel-global',
        group: 'MODULES',
        label: '국내 vs 글로벌 아크 레이더',
        sub: '11개국 · OECD · UNESCO · arXiv 벤치마킹',
        keywords: '글로벌 해외 아크 global oecd unesco',
        icon: Globe2,
        run: () => (onNavigateIntelLens ? onNavigateIntelLens('global') : onNavigateView('intel')),
      },
      {
        id: 'nav-intel-lifecycle',
        group: 'MODULES',
        label: '5단계 정책 생애주기 파이프라인',
        sub: '학술 → 국책 → 입법 → 시행 → 언론',
        keywords: '생애주기 타임라인 lifecycle pipeline',
        icon: GitBranch,
        run: () => (onNavigateIntelLens ? onNavigateIntelLens('lifecycle') : onNavigateView('intel')),
      },
      {
        id: 'nav-intel-calendar',
        group: 'MODULES',
        label: '정책 일정 · D-Day 카운트다운 레이더',
        sub: '시행·마감 기준일 자동 추적',
        keywords: '일정 캘린더 마감 dday calendar',
        icon: Calendar,
        run: () => (onNavigateIntelLens ? onNavigateIntelLens('calendar') : onNavigateView('intel')),
      },
      {
        id: 'nav-reports',
        group: 'MODULES',
        label: '공문서 브리핑 스튜디오 (DOC)',
        sub: '6대 챕터 보고서 · HWPX/DOCX/A4 인쇄',
        keywords: '보고서 리포트 브리핑 인쇄 reports hwpx docx',
        icon: FileText,
        run: () => onNavigateView('reports'),
      },
      {
        id: 'act-collect',
        group: 'SYSTEM CONTROLS',
        label: '42개 채널 수집 관제 센터',
        sub: '실시간 스캔 · 헬스 매트릭스 · 첨부 파싱',
        keywords: '수집 동기화 채널 헬스 collect sync',
        icon: RefreshCw,
        run: () => onOpenCollect(),
      },
      ...(onOpenWatch
        ? [
            {
              id: 'act-watch',
              group: 'SYSTEM CONTROLS',
              label: '워치리스트 시그널 알림 센터',
              sub: '키워드 감시 센서 · Webhook · RSS',
              keywords: '알림 워치리스트 감시 watch alert rss',
              icon: Bell,
              run: () => onOpenWatch(),
            },
          ]
        : []),
      ...(onOpenAi
        ? [
            {
              id: 'act-ai',
              group: 'SYSTEM CONTROLS',
              label: '정책 AI 코어 & MCP 터미널',
              sub: '근거 인용 Q&A · 로컬 Ollama/LM Studio',
              keywords: 'ai 챗봇 질문 mcp ollama llm jarvis',
              icon: Bot,
              run: () => onOpenAi(),
            },
          ]
        : []),
      {
        id: 'act-bookmarks',
        group: 'SYSTEM CONTROLS',
        label: '저장한 정책 도시에 모아보기',
        sub: '북마크 전용 필터 활성화',
        keywords: '북마크 저장 스크랩 bookmark',
        icon: Bookmark,
        run: () => onToggleBookmarks(),
      },
      ...(onToggleCalm
        ? [
            {
              id: 'act-calm',
              group: 'SYSTEM CONTROLS',
              label: calmMode ? '라이브 모션·자동 순환 재생' : '모션 정지 (Calm Mode)',
              sub: '회전·펄스·자동 스포트라이트 즉시 토글',
              keywords: '모션 정지 calm pause auto motion',
              icon: calmMode ? Play : Pause,
              run: () => onToggleCalm(),
            },
          ]
        : []),
      {
        id: 'act-theme',
        group: 'SYSTEM CONTROLS',
        label: theme === 'dark' ? '라이트 택티컬 테마로 전환' : '다크 상황실 HUD로 전환',
        sub: '화면 테마 즉시 전환',
        keywords: '다크 라이트 테마 theme dark light',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => onToggleTheme(),
      },
      {
        id: 'act-reset',
        group: 'SYSTEM CONTROLS',
        label: '모든 검색어 · 필터 초기화',
        sub: '전체 범위 복귀',
        keywords: '초기화 리셋 reset clear',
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

    POLICY_CATEGORY_OPTIONS.filter((c) => c.value !== '전체').forEach((cat) => {
      if (!q || cat.label.toLowerCase().includes(q) || cat.value.toLowerCase().includes(q)) {
        result.push({
          id: `cat-${cat.value}`,
          group: 'DOMAINS',
          label: `${cat.label} 필터 적용`,
          sub: cat.value,
          colorVar: cat.colorVar,
          icon: getCategoryIcon(cat.value),
          run: () => onSelectCategory(cat.value),
        });
      }
    });

    return result;
  }, [
    query,
    documents,
    theme,
    calmMode,
    onApplySearch,
    onOpenPolicy,
    onNavigateView,
    onNavigateIntelLens,
    onOpenCollect,
    onOpenWatch,
    onOpenAi,
    onToggleBookmarks,
    onToggleCalm,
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
      ariaLabel="통합 명령 팔레트"
    >
      <div className="flex items-center gap-2.5 border-b border-[var(--border-default)] px-4 h-12">
        <Search size={15} className="shrink-0 text-[var(--accent)]" />
        <input
          id="kepass-command-input"
          name="command"
          ref={inputRef}
          type="text"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="모듈 이동, 정책 검색, 필터, 수집, AI 명령..."
          className="w-full min-w-0 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label="검색어 지우기"
          >
            <X size={13} />
          </button>
        )}
        <kbd className="hidden sm:inline-flex items-center rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
          ESC
        </kbd>
      </div>

      <div className="max-h-[390px] overflow-y-auto p-2">
        {grouped.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
            일치하는 정책이나 명령이 없습니다.
          </div>
        ) : (
          grouped.map(([groupName, groupItems]) => (
            <div key={groupName} className="mb-2 last:mb-0">
              <div className="px-2.5 py-1 hud-mono-label text-[var(--text-dim)]">{groupName}</div>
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
                        'flex w-full items-center justify-between gap-3 rounded-[9px] px-2.5 py-1.5 text-left transition-colors',
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border',
                            isActive
                              ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[var(--text-inverse)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                          )}
                          style={!isActive && item.colorVar ? { color: item.colorVar } : undefined}
                        >
                          <Icon size={13.5} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[12.5px] font-semibold">{item.label}</div>
                          {item.sub && (
                            <div
                              className={cn(
                                'truncate text-[11px]',
                                isActive ? 'opacity-80' : 'text-[var(--text-muted)]'
                              )}
                            >
                              {item.sub}
                            </div>
                          )}
                        </div>
                      </div>
                      {isActive && <CornerDownLeft size={12.5} className="shrink-0 opacity-75" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-void)]/70 px-4 py-1.5 font-mono text-[10px] text-[var(--text-dim)]">
        <div className="flex items-center gap-3">
          <span>↑↓ NAV</span>
          <span>↵ EXEC</span>
          <span>1-4 VIEW</span>
        </div>
        <span>K-EPASS COMMAND ORB</span>
      </div>
    </AppDialog>
  );
}
