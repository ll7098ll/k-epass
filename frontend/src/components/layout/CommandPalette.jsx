import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  Radar,
  List,
  Network,
  FileText,
  RefreshCw,
  Sun,
  Moon,
  Monitor,
  RotateCcw,
  ArrowRight,
  Bookmark,
  CornerDownLeft,
  X,
  Map as MapIcon,
  Globe2,
  Orbit,
  Bot,
  Crosshair,
  Pause,
  Play,
} from 'lucide-react';
import { AppDialog } from '../ui/Dialog';
import { POLICY_CATEGORY_OPTIONS, POLICY_REGIONS, getCategoryLabel } from '../../constants/categories';
import { GLOBAL_REGION_NODES } from '../../data/geo/geoRegistry';
import { cn } from '../../lib/cn';

/**
 * 글로벌 ⌘K / Ctrl+K J.A.R.V.I.S. 커맨드 콘솔.
 * - 슬래시 명령(/focus, /map, /theme, /ask, /collect, /reset) 및 키보드 탐색 지원
 */
export default function CommandPalette({
  open,
  onOpenChange,
  documents = [],
  theme,
  themePref = 'light',
  onSetThemePref,
  onNavigateView,
  onChangeMapMode,
  onFocusRegion,
  onSelectCategory,
  onApplySearch,
  onOpenPolicy,
  onOpenCollect,
  onOpenAi,
  onOpenWatch,
  onResetFilters,
  onToggleBookmarks,
  motionPaused = false,
  onToggleMotion,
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
    const raw = query.trim();
    const q = raw.toLowerCase();
    const result = [];

    // 0. J.A.R.V.I.S. 슬래시 명령 즉석 파싱
    if (q.startsWith('/ask ')) {
      const prompt = raw.slice(5).trim();
      if (prompt) {
        result.push({
          id: 'cmd-ask',
          group: 'J.A.R.V.I.S. 명령',
          label: `로컬 AI 코파일럿에 질의: "${prompt}"`,
          sub: '로컬 AI Q&A 패널 열기',
          icon: Bot,
          run: () => onOpenAi && onOpenAi(prompt),
        });
      }
    }

    if (q.startsWith('/focus ') || q.startsWith('/지역 ')) {
      const targetTxt = raw.replace(/^\/(focus|지역)\s+/i, '').trim().toLowerCase();
      const regionPool = [
        ...POLICY_REGIONS.filter((r) => r.value !== '전체'),
        ...GLOBAL_REGION_NODES.filter((g) => !g.isHub).map((g) => ({
          value: g.filterValue || g.id,
          label: g.label,
        })),
      ];
      regionPool
        .filter(
          (r) =>
            !targetTxt ||
            r.label.toLowerCase().includes(targetTxt) ||
            r.value.toLowerCase().includes(targetTxt)
        )
        .slice(0, 6)
        .forEach((r) => {
          result.push({
            id: `focus-${r.value}`,
            group: '지도 타깃 락온 (/focus)',
            label: `${r.label} 타깃 잠금`,
            sub: `상황실 지도 포커스 · ${r.value}`,
            icon: Crosshair,
            run: () => onFocusRegion && onFocusRegion(r.value),
          });
        });
    }

    // 1. 일반 검색어 즉시 필터링 액션
    if (q && !q.startsWith('/')) {
      result.push({
        id: 'apply-search',
        group: '아카이브 전문 검색',
        label: `'${raw}' 전체 정책에서 FTS5 검색`,
        sub: '정책 피드로 이동하여 검색 적용',
        icon: Search,
        run: () => onApplySearch(raw),
      });
    }

    // 2. 문서 매칭 (최대 5건)
    if (q && !q.startsWith('/') && documents.length > 0) {
      const matchedDocs = documents
        .filter((d) =>
          [d.translated_title, d.title, d.source_name, d.keywords, d.region]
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

    // 3. 4대 작전 모듈 & 지도 시점 전환
    const actions = [
      {
        id: 'nav-ops',
        group: '작전 모듈 이동',
        label: '1. 통합 상황실 (OPS CENTER)',
        sub: '60fps 전략 지도 · 텔레메트리 · 42채널 관제',
        keywords: '상황실 지도 ops radar home /ops 1',
        icon: Radar,
        run: () => onNavigateView('ops'),
      },
      {
        id: 'nav-feed',
        group: '작전 모듈 이동',
        label: '2. 정책 피드 · 스플릿 워크벤치',
        sub: 'FTS5 전문 검색 · 카드/테이블/스플릿 리더 · CSV',
        keywords: '목록 피드 feed list /feed 2',
        icon: List,
        run: () => onNavigateView('feed'),
      },
      {
        id: 'nav-trends',
        group: '작전 모듈 이동',
        label: '3. 심층 분석실 (ANALYTICS LAB)',
        sub: '60fps 지식 연결망 · 16시도 비교 · 국내vs해외 · 생애주기',
        keywords: '동향 그래프 분석실 trends analytics /lab 3',
        icon: Network,
        run: () => onNavigateView('trends'),
      },
      {
        id: 'nav-reports',
        group: '작전 모듈 이동',
        label: '4. 공문서 보고서실 (BRIEFING ROOM)',
        sub: '6대 챕터 편찬 · HWPX/DOCX 내보내기 · A4 인쇄',
        keywords: '보고서 리포트 인쇄 reports /report 4',
        icon: FileText,
        run: () => onNavigateView('reports'),
      },
      {
        id: 'map-korea',
        group: '전략 지도 시점 (/map)',
        label: '대한민국 16개 시도 관제 지도',
        sub: '국내 교육부 · 전국 시도교육청 Choropleth & 아크',
        keywords: '한국 대한민국 시도 지도 /map kr korea',
        icon: MapIcon,
        run: () => {
          onNavigateView('ops');
          if (onChangeMapMode) onChangeMapMode('korea');
        },
      },
      {
        id: 'map-world',
        group: '전략 지도 시점 (/map)',
        label: '글로벌 전술 평면 지도',
        sub: '해외 11개국 · OECD · UNESCO 대권항로 시그널 아크',
        keywords: '세계 글로벌 해외 지도 /map world',
        icon: Globe2,
        run: () => {
          onNavigateView('ops');
          if (onChangeMapMode) onChangeMapMode('world');
        },
      },
      {
        id: 'map-globe',
        group: '전략 지도 시점 (/map)',
        label: '3D 회전 홀로그램 글로브',
        sub: '드래그 회전 · flyTo 타깃 추적 3D 지구본',
        keywords: '글로브 3d 지구본 /map globe',
        icon: Orbit,
        run: () => {
          onNavigateView('ops');
          if (onChangeMapMode) onChangeMapMode('globe');
        },
      },
      {
        id: 'theme-light',
        group: '듀얼 테마 (/theme)',
        label: `DAYLIGHT LAB (라이트 관제)${themePref === 'light' ? ' · 적용 중' : ''}`,
        sub: '주간 스타크 연구실 · 에어로스페이스 청사진 HUD',
        keywords: '라이트 밝은 /theme light daylight',
        icon: Sun,
        run: () => onSetThemePref && onSetThemePref('light'),
      },
      {
        id: 'theme-dark',
        group: '듀얼 테마 (/theme)',
        label: `OBSIDIAN OPS (다크 상황실)${themePref === 'dark' ? ' · 적용 중' : ''}`,
        sub: '야간 지휘 상황실 · 홀로그램 시안 HUD',
        keywords: '다크 어두운 /theme dark obsidian',
        icon: Moon,
        run: () => onSetThemePref && onSetThemePref('dark'),
      },
      {
        id: 'theme-system',
        group: '듀얼 테마 (/theme)',
        label: `시스템 설정 자동 추적${themePref === 'system' ? ` · 현재 ${theme}` : ''}`,
        sub: 'OS 라이트/다크 환경 자동 동기화',
        keywords: '시스템 자동 /theme system auto',
        icon: Monitor,
        run: () => onSetThemePref && onSetThemePref('system'),
      },
      {
        id: 'act-collect',
        group: '시스템 제어',
        label: '42개 채널 자료 수집 제어 센터',
        sub: '실시간 수집 실행 · 오토세이브 주기 · 첨부 파싱',
        keywords: '수집 동기화 /collect sync',
        icon: RefreshCw,
        run: () => onOpenCollect(),
      },
      {
        id: 'act-watch',
        group: '시스템 제어',
        label: '워치리스트 · 실시간 경보 센터',
        sub: '키워드 경보 규칙 · Webhook · 맞춤 RSS 2.0',
        keywords: '워치 알림 경보 /watch alert',
        icon: Crosshair,
        run: () => onOpenWatch && onOpenWatch(),
      },
      {
        id: 'act-ai',
        group: '시스템 제어',
        label: '로컬 AI 코파일럿 · MCP 연동 센터',
        sub: '인용 기반 정책 Q&A · Ollama/LM Studio 설정',
        keywords: 'ai 코파일럿 질문 /ask mcp',
        icon: Bot,
        run: () => onOpenAi && onOpenAi(),
      },
      {
        id: 'act-motion',
        group: '시스템 제어',
        label: motionPaused ? '상황실 실시간 모션 재개' : '상황실 애니메이션 일시정지',
        sub: '레이더 스윕·티커·3D 자전 모션 토글 (WCAG 2.2.2)',
        keywords: '모션 정지 재생 /motion pause play',
        icon: motionPaused ? Play : Pause,
        run: () => onToggleMotion && onToggleMotion(),
      },
      {
        id: 'act-bookmarks',
        group: '시스템 제어',
        label: '저장한 자료(스크랩) 모아보기',
        sub: '북마크된 정책 자료만 필터링',
        keywords: '북마크 저장 스크랩 bookmark',
        icon: Bookmark,
        run: () => onToggleBookmarks(),
      },
      {
        id: 'act-reset',
        group: '시스템 제어',
        label: '모든 검색어 · 지역 · 필터 초기화',
        sub: '전체 관제 상태로 복귀',
        keywords: '초기화 리셋 /reset',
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
          label: `${cat.label} 정책 필터`,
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
    themePref,
    motionPaused,
    onApplySearch,
    onOpenPolicy,
    onNavigateView,
    onChangeMapMode,
    onFocusRegion,
    onSetThemePref,
    onOpenCollect,
    onOpenAi,
    onOpenWatch,
    onToggleMotion,
    onToggleBookmarks,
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
      maxWidthClass="max-w-[620px]"
      ariaLabel="J.A.R.V.I.S. 커맨드 콘솔"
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
          placeholder="정책 검색 또는 명령 입력 (/focus 서울, /map globe, /theme dark, /ask ...)"
          className="w-full min-w-0 bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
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
        <kbd className="hidden sm:inline-flex items-center rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)]">
          ESC
        </kbd>
      </div>

      {/* 명령 리스트 */}
      <div className="hud-scroll max-h-[60vh] p-2">
        {grouped.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
            일치하는 정책이나 명령이 없습니다.
          </div>
        ) : (
          grouped.map(([groupName, groupItems]) => (
            <div key={groupName} className="mb-2 last:mb-0">
              <div className="hud-eyebrow px-2.5 py-1.5">{groupName}</div>
              <div className="flex flex-col gap-0.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const active = item.flatIndex === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(item.flatIndex)}
                      onClick={() => executeItem(item)}
                      className={cn(
                        'flex w-full items-center justify-between gap-3 rounded-[9px] px-2.5 py-2 text-left transition-colors',
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.colorVar ? (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.colorVar }}
                          />
                        ) : (
                          <Icon
                            size={15}
                            className={cn(
                              'shrink-0',
                              active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                            )}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold">{item.label}</div>
                          {item.sub && (
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {item.sub}
                            </div>
                          )}
                        </div>
                      </div>
                      {active && <CornerDownLeft size={13} className="shrink-0 opacity-75" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* 하단 단축키 힌트 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-4 py-2 font-mono text-[10.5px] text-[var(--text-muted)]">
        <div className="flex items-center gap-3">
          <span>↑↓ 이동</span>
          <span>↵ 실행</span>
          <span>1-4 모드</span>
          <span>M 지도</span>
          <span>T 테마</span>
        </div>
        <span className="text-[var(--accent)] font-bold">K-EPASS COMMAND CORE</span>
      </div>
    </AppDialog>
  );
}
