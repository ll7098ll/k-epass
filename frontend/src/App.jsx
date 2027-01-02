import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { flushSync } from 'react-dom';
import { Toaster, toast } from 'sonner';
import { ArrowUp } from 'lucide-react';

import CommandBar from './components/layout/CommandBar';
import LiveIntelTicker from './components/layout/LiveIntelTicker';
import BottomMobileNav from './components/layout/BottomMobileNav';
import OpsCenterView from './components/ops/OpsCenterView';
import PolicyFeedView from './components/feed/PolicyFeedView';
import PolicyDetailModal from './components/feed/PolicyDetailModal';
import { TooltipProvider, AppTooltip } from './components/ui/Tooltip';
import { AppAlertDialog } from './components/ui/Dialog';
import { InsightsSkeleton, PolicyCardSkeleton } from './components/ui/Skeleton';
import { API_BASE, IS_STATIC_MODE, apiFetch } from './api/client';
import { useThemeMode } from './hooks/useThemeMode';
import { useMotionControl } from './hooks/useMotionControl';
import { useHudAudio } from './hooks/useHudAudio';
import { resolveChannelMeta, isGlobalRegion } from './data/geo/geoRegistry';
import { cn } from './lib/cn';

const CommandPalette = lazy(() => import('./components/layout/CommandPalette'));
const InsightsView = lazy(() => import('./components/analytics/InsightsView'));
const ReportsView = lazy(() => import('./components/panels/ReportsView'));
const CollectModal = lazy(() => import('./components/panels/CollectModal'));
const WatchModal = lazy(() => import('./components/panels/WatchModal'));
const AiAssistantModal = lazy(() => import('./components/panels/AiAssistantModal'));

function readInitialUrlParams() {
  if (typeof window === 'undefined') return {};
  const sp = new URLSearchParams(window.location.search);
  const rawView = sp.get('view');
  const view =
    rawView === 'ops' || rawView === 'feed' || rawView === 'trends' || rawView === 'reports'
      ? rawView
      : rawView === 'analytics'
        ? 'trends'
        : 'ops';
  const rawMap = sp.get('map');
  const mapMode = rawMap === 'world' || rawMap === 'globe' || rawMap === 'korea' ? rawMap : 'korea';
  const days = sp.get('days');
  const docId = sp.get('doc');
  return {
    view,
    mapMode,
    category: sp.get('category') || '전체',
    docType: sp.get('doc_type') || '전체',
    region: sp.get('region') || '전체',
    schoolLevel: sp.get('school_level') || '전체',
    impactLevel: sp.get('impact') || '전체',
    daysAgo: days && !Number.isNaN(Number(days)) ? Number(days) : null,
    sortOrder: sp.get('sort') || 'latest',
    searchQuery: sp.get('q') || '',
    docId: docId && !Number.isNaN(Number(docId)) ? Number(docId) : null,
  };
}

function runWithViewTransition(callback, focusTargetRef = null) {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !prefersReduced
  ) {
    const transition = document.startViewTransition(() => {
      flushSync(callback);
    });
    transition.finished.finally(() => {
      if (focusTargetRef?.current) {
        focusTargetRef.current.focus({ preventScroll: true });
      }
    });
  } else {
    callback();
    if (focusTargetRef?.current) {
      focusTargetRef.current.focus({ preventScroll: true });
    }
  }
}

export default function App() {
  // 1. 듀얼 테마 (DAYLIGHT LAB 라이트 기본 ↔ OBSIDIAN OPS 다크 전환 + 아이리스 리빌)
  const { theme, themePref, setThemePref, toggleTheme } = useThemeMode();

  // 2. WCAG 2.2.2 LIVE/PAUSE 모션 제어 + 선택형 HUD 미세 효과음 (기본 OFF)
  const { motionPaused, shouldAnimate, toggleMotionPaused } = useMotionControl();
  const { sfxEnabled, toggleSfx, playCue } = useHudAudio();

  // 3. 모바일 뷰포트 감지
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 4. 4대 작전 모듈 라우팅 ('ops' 기본 | 'feed' | 'trends' | 'reports') + 지도 시점 ('korea' 기본 | 'world' | 'globe')
  const [initialUrl] = useState(() => readInitialUrlParams());
  const [activeView, setActiveView] = useState(initialUrl.view || 'ops');
  const [mapMode, setMapMode] = useState(initialUrl.mapMode || 'korea');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  // 상황실 독 접기/펼치기 & 지도 전체화면 상태
  const [leftDockCollapsed, setLeftDockCollapsed] = useState(false);
  const [rightDockCollapsed, setRightDockCollapsed] = useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);

  // 분석실/모달 점프용 초기 컨텍스트
  const [analyticsJump, setAnalyticsJump] = useState({ tab: null, viz: null, region: null, nonce: 0 });
  const [watchInitialRegion, setWatchInitialRegion] = useState(null);
  const [aiInitialQuestion, setAiInitialQuestion] = useState('');

  // 5. 모달 & 커맨드 콘솔 상태
  const [selectedPolicy, setSelectedPolicy] = useState(null);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isClearBookmarksOpen, setIsClearBookmarksOpen] = useState(false);
  const [isWatchModalOpen, setIsWatchModalOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [unreadAlertCount, setUnreadAlertCount] = useState(0);
  const [aiConfig, setAiConfig] = useState(null);
  const [collections, setCollections] = useState([]);

  // 6. 실시간 SSE 수집 & 텔레메트리 이벤트 상태
  const [collectConfig, setCollectConfig] = useState(null);
  const [liveProgress, setLiveProgress] = useState({ scanned: 0, total: 42, added: 0 });
  const [liveSavedCount, setLiveSavedCount] = useState(0);
  const [scanningSource, setScanningSource] = useState(null);
  const [liveEvents, setLiveEvents] = useState([]);
  const [ssePulses, setSsePulses] = useState([]);

  // 7. 데이터 상태
  const [documents, setDocuments] = useState([]);
  const [allDocuments, setAllDocuments] = useState([]);
  const [trends, setTrends] = useState(null);
  const [reports, setReports] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedReport, setSelectedReport] = useState(null);

  // 8. 저장한 자료 (기존 localStorage 키 호환 유지)
  const [bookmarks, setBookmarks] = useState(() => {
    try {
      const saved = localStorage.getItem('eduradar_bookmarks');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('eduradar_bookmarks', JSON.stringify(bookmarks));
    } catch {}
  }, [bookmarks]);

  // 9. 검색 & 필터 · 페이지네이션 상태
  const PAGE_SIZE = 40;
  const [searchQuery, setSearchQuery] = useState(initialUrl.searchQuery || '');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(initialUrl.searchQuery || '');
  const [selectedCategory, setSelectedCategory] = useState(initialUrl.category || '전체');
  const [selectedDocType, setSelectedDocType] = useState(initialUrl.docType || '전체');
  const [selectedRegion, setSelectedRegion] = useState(initialUrl.region || '전체');
  const [selectedSchoolLevel, setSelectedSchoolLevel] = useState(initialUrl.schoolLevel || '전체');
  const [selectedImpactLevel, setSelectedImpactLevel] = useState(initialUrl.impactLevel || '전체');
  const [selectedDaysAgo, setSelectedDaysAgo] = useState(initialUrl.daysAgo ?? null);
  const [sortOrder, setSortOrder] = useState(initialUrl.sortOrder || 'latest');
  const [totalDocsCount, setTotalDocsCount] = useState(0);
  const [hasMoreDocs, setHasMoreDocs] = useState(false);
  const [loadingMoreDocs, setLoadingMoreDocs] = useState(false);
  const [fts5Used, setFts5Used] = useState(false);
  const [graphMinEdge, setGraphMinEdge] = useState(1);
  const [graphTopN, setGraphTopN] = useState(90);
  const [includeGraphDocs, setIncludeGraphDocs] = useState(false);
  const [keywordMode, setKeywordMode] = useState('policy');
  const [selectedFacet, setSelectedFacet] = useState('all');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 260);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // 10. 로딩 & 알림 상태
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const mainRef = useRef(null);
  const docsAbortRef = useRef(null);
  const trendsAbortRef = useRef(null);
  const sseConnectedRef = useRef(false);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 280);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToTop = useCallback(() => window.scrollTo({ top: 0, behavior: 'smooth' }), []);

  const navigateView = useCallback(
    (nextView) => {
      if (nextView === activeView) {
        scrollToTop();
        return;
      }
      playCue('switch');
      runWithViewTransition(() => {
        setActiveView(nextView);
      }, mainRef);
      scrollToTop();
    },
    [activeView, scrollToTop, playCue]
  );

  // 글로벌 J.A.R.V.I.S. 키보드 조종계 (⌘K, 1-4, M, T, [, ], F, Esc)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((v) => !v);
        return;
      }

      const tag = e.target?.tagName?.toLowerCase();
      const isTyping =
        tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
      const anyModalOpen =
        isCommandOpen ||
        isCollectModalOpen ||
        isWatchModalOpen ||
        isAiModalOpen ||
        Boolean(selectedPolicy) ||
        isClearBookmarksOpen;

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Escape' && !anyModalOpen) {
        if (mapFullscreen) {
          setMapFullscreen(false);
        } else if (selectedRegion !== '전체') {
          setSelectedRegion('전체');
        }
        return;
      }

      if (anyModalOpen) return;

      if (e.key === '1') navigateView('ops');
      else if (e.key === '2') navigateView('feed');
      else if (e.key === '3') navigateView('trends');
      else if (e.key === '4') navigateView('reports');
      else if (e.key.toLowerCase() === 'm') {
        playCue('switch');
        setMapMode((prev) => (prev === 'korea' ? 'world' : prev === 'world' ? 'globe' : 'korea'));
      } else if (e.key.toLowerCase() === 't') {
        playCue('switch');
        toggleTheme();
      } else if (e.key === '[' && activeView === 'ops') {
        setLeftDockCollapsed((v) => !v);
      } else if (e.key === ']' && activeView === 'ops') {
        setRightDockCollapsed((v) => !v);
      } else if (e.key.toLowerCase() === 'f' && activeView === 'ops') {
        setMapFullscreen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isCommandOpen,
    isCollectModalOpen,
    isWatchModalOpen,
    isAiModalOpen,
    selectedPolicy,
    isClearBookmarksOpen,
    mapFullscreen,
    selectedRegion,
    activeView,
    navigateView,
    toggleTheme,
    playCue,
  ]);

  const showStatus = useCallback((msg, type = 'info') => {
    if (type === 'success') toast.success(msg);
    else if (type === 'error') toast.error(msg);
    else toast(msg);
  }, []);

  const toggleBookmark = useCallback(
    (doc) => {
      const exists = bookmarks.some((b) => b.id === doc.id);
      setBookmarks((prev) => {
        if (exists) return prev.filter((b) => b.id !== doc.id);
        return [doc, ...prev];
      });
      if (exists) {
        showStatus('저장한 자료에서 해제했습니다.', 'info');
        apiFetch(`/api/workspace/bookmarks/${doc.id}`, { method: 'DELETE' }).catch(() => {});
      } else {
        showStatus('자료를 저장했습니다.', 'success');
        apiFetch('/api/workspace/bookmarks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc_id: doc.id, collection_id: 1, status: 'unread' }),
        }).catch(() => {});
      }
    },
    [bookmarks, showStatus]
  );

  const handleSaveWorkspaceNote = useCallback(
    async (doc, payload) => {
      if (!doc?.id) return;
      try {
        const res = await apiFetch('/api/workspace/bookmarks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            doc_id: doc.id,
            collection_id: payload.collection_id || 1,
            status: payload.status || 'reviewing',
            memo: payload.memo || '',
          }),
        });
        const respBody = res.ok ? await res.json() : null;
        const wsObj = respBody?.workspace || {
          collection_id: payload.collection_id || 1,
          status: payload.status || 'reviewing',
          memo: payload.memo || '',
        };
        const mergedDoc = { ...(respBody?.id ? respBody : doc), workspace: wsObj };
        setSelectedPolicy((curr) => (curr && curr.id === doc.id ? mergedDoc : curr));
        setBookmarks((prev) => {
          const exists = prev.some((b) => b.id === doc.id);
          if (exists) return prev.map((b) => (b.id === doc.id ? mergedDoc : b));
          return [mergedDoc, ...prev];
        });
        showStatus('검토 메모와 폴더를 저장했습니다.', 'success');
      } catch {
        showStatus('메모 저장 중 오류가 발생했습니다.', 'error');
      }
    },
    [showStatus]
  );

  const handleUpdatePolicy = useCallback((updatedDoc) => {
    if (!updatedDoc?.id) return;
    setSelectedPolicy((curr) => (curr && curr.id === updatedDoc.id ? { ...curr, ...updatedDoc } : curr));
    setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? { ...d, ...updatedDoc } : d)));
    setAllDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? { ...d, ...updatedDoc } : d)));
    setBookmarks((prev) => prev.map((b) => (b.id === updatedDoc.id ? { ...b, ...updatedDoc } : b)));
  }, []);

  const confirmClearAllBookmarks = useCallback(() => {
    const ids = bookmarks.map((b) => b.id);
    setBookmarks([]);
    setOnlyBookmarked(false);
    ids.forEach((id) => {
      apiFetch(`/api/workspace/bookmarks/${id}`, { method: 'DELETE' }).catch(() => {});
    });
    showStatus('저장한 자료를 모두 비웠습니다.', 'info');
  }, [bookmarks, showStatus]);

  const exportListToCSV = useCallback(
    (list, filenamePrefix = 'K-EPASS_교육정책') => {
      if (!list || list.length === 0) {
        showStatus('내보낼 정책 자료가 없습니다.', 'info');
        return;
      }
      const headers = ['번호', '발행기관', '지역', '분야', '유형', '구분', '제목', '키워드', '발행일', '원문URL'];
      const rows = list.map((doc, idx) => [
        idx + 1,
        `"${(doc.source_name || '').replace(/"/g, '""')}"`,
        `"${(doc.region || '').replace(/"/g, '""')}"`,
        `"${(doc.category || '').replace(/"/g, '""')}"`,
        `"${(doc.doc_type || 'press').replace(/"/g, '""')}"`,
        `"${doc.impact_level === 'HIGH' ? '주요 정책' : '일반'}"`,
        `"${(doc.translated_title || doc.title || '').replace(/"/g, '""')}"`,
        `"${(doc.keywords || '').replace(/"/g, '""')}"`,
        `"${doc.published_at ? new Date(doc.published_at).toISOString().split('T')[0] : ''}"`,
        `"${(doc.url || '').replace(/"/g, '""')}"`,
      ]);
      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filenamePrefix}_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showStatus('CSV 파일을 저장했습니다.', 'success');
    },
    [showStatus]
  );

  // API 조회 함수들
  const fetchStats = useCallback(async () => {
    try {
      const res = await apiFetch('/api/stats');
      if (res.ok) setStats(await res.json());
    } catch (err) {
      console.error('통계 조회 실패', err);
    }
  }, []);

  // 상황실 지도 전역 히트맵용 넓은 문서 스냅샷 조회 (최대 600건)
  const fetchMapSnapshot = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: '600', offset: '0', include_meta: 'true' });
      if (selectedDaysAgo) params.append('days_ago', String(selectedDaysAgo));
      const res = await apiFetch(`/api/documents?${params.toString()}`);
      if (res.ok) {
        const payload = await res.json();
        const items = Array.isArray(payload) ? payload : payload.items || [];
        setAllDocuments(items);
      }
    } catch {}
  }, [selectedDaysAgo]);

  const fetchDocuments = useCallback(
    async ({ append = false, nextOffset = 0 } = {}) => {
      if (!append && docsAbortRef.current) docsAbortRef.current.abort();
      const controller = new AbortController();
      if (!append) docsAbortRef.current = controller;

      if (append) setLoadingMoreDocs(true);
      else setLoadingDocs(true);

      try {
        const params = new URLSearchParams();
        if (selectedCategory !== '전체') params.append('category', selectedCategory);
        if (selectedDocType !== '전체') params.append('doc_type', selectedDocType);
        if (selectedRegion !== '전체') params.append('region', selectedRegion);
        if (selectedSchoolLevel !== '전체') params.append('school_level', selectedSchoolLevel);
        if (selectedImpactLevel !== '전체') params.append('impact_level', selectedImpactLevel);
        if (selectedDaysAgo) params.append('days_ago', String(selectedDaysAgo));
        if (sortOrder) params.append('sort_by', sortOrder);
        if (debouncedSearchQuery.trim()) params.append('search', debouncedSearchQuery.trim());
        params.append('limit', String(PAGE_SIZE));
        params.append('offset', String(nextOffset));
        params.append('include_meta', 'true');

        const res = await apiFetch(`/api/documents?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const payload = await res.json();
          const items = Array.isArray(payload) ? payload : payload.items || [];
          const total = Array.isArray(payload) ? items.length : Number(payload.total ?? items.length);
          const hasMore = Array.isArray(payload) ? false : Boolean(payload.has_more);
          setTotalDocsCount(total);
          setHasMoreDocs(hasMore);
          setFts5Used(Boolean(!Array.isArray(payload) && payload.fts5_used));
          if (append) {
            setDocuments((prev) => {
              const existingIds = new Set(prev.map((d) => d.id));
              return [...prev, ...items.filter((d) => !existingIds.has(d.id))];
            });
          } else {
            setDocuments(items);
          }
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        console.error('문서 목록 조회 실패', err);
        showStatus('정책 목록을 불러오지 못했습니다.', 'error');
      } finally {
        if (append) setLoadingMoreDocs(false);
        else if (docsAbortRef.current === controller) setLoadingDocs(false);
      }
    },
    [
      selectedCategory,
      selectedDocType,
      selectedRegion,
      selectedSchoolLevel,
      selectedImpactLevel,
      selectedDaysAgo,
      sortOrder,
      debouncedSearchQuery,
      showStatus,
    ]
  );

  const loadMoreDocuments = useCallback(() => {
    if (loadingMoreDocs || loadingDocs || !hasMoreDocs) return;
    fetchDocuments({ append: true, nextOffset: documents.length });
  }, [loadingMoreDocs, loadingDocs, hasMoreDocs, documents.length, fetchDocuments]);

  const fetchTrends = useCallback(async () => {
    if (trendsAbortRef.current) trendsAbortRef.current.abort();
    const controller = new AbortController();
    trendsAbortRef.current = controller;

    setLoadingTrends(true);
    try {
      const params = new URLSearchParams();
      if (selectedCategory !== '전체') params.append('category', selectedCategory);
      if (selectedDocType !== '전체') params.append('doc_type', selectedDocType);
      if (selectedRegion !== '전체') params.append('region', selectedRegion);
      if (selectedSchoolLevel !== '전체') params.append('school_level', selectedSchoolLevel);
      if (selectedImpactLevel !== '전체') params.append('impact_level', selectedImpactLevel);
      if (selectedDaysAgo) params.append('days_ago', String(selectedDaysAgo));
      if (debouncedSearchQuery.trim()) params.append('search', debouncedSearchQuery.trim());
      params.append('top_n', String(graphTopN));
      params.append('min_edge', String(graphMinEdge));
      params.append('keyword_mode', keywordMode || 'policy');
      if (selectedFacet && selectedFacet !== 'all') params.append('facet', selectedFacet);
      if (includeGraphDocs) params.append('include_docs', 'true');

      const res = await apiFetch(`/api/analytics/insights?${params.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        setTrends(await res.json());
      } else {
        showStatus('키워드·연결망 분석 데이터를 불러오지 못했습니다.', 'error');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error('동향 조회 실패', err);
      showStatus('키워드·연결망 분석 조회 중 오류가 발생했습니다.', 'error');
    } finally {
      if (trendsAbortRef.current === controller) setLoadingTrends(false);
    }
  }, [
    selectedCategory,
    selectedDocType,
    selectedRegion,
    selectedSchoolLevel,
    selectedImpactLevel,
    selectedDaysAgo,
    debouncedSearchQuery,
    graphMinEdge,
    graphTopN,
    includeGraphDocs,
    keywordMode,
    selectedFacet,
    showStatus,
  ]);

  const fetchReports = useCallback(async () => {
    try {
      const res = await apiFetch('/api/reports');
      if (res.ok) {
        const data = await res.json();
        setReports(data);
        if (data.length > 0) {
          setSelectedReport((prev) => prev || data[0]);
        }
      }
    } catch (err) {
      console.error('보고서 목록 조회 실패', err);
    }
  }, []);

  const fetchCollectConfig = useCallback(async () => {
    try {
      const res = await apiFetch('/api/autosave/config');
      if (res.ok) {
        const data = await res.json();
        setCollectConfig(data);
        if (typeof data.running === 'boolean') setIsCollecting(data.running);
      }
    } catch (err) {
      console.error('수집 설정 조회 실패', err);
    }
  }, []);

  const fetchWorkspaceAndAlerts = useCallback(async () => {
    try {
      const [colRes, bmRes, notifRes, aiRes] = await Promise.all([
        apiFetch('/api/workspace/collections'),
        apiFetch('/api/workspace/bookmarks'),
        apiFetch('/api/watch/notifications?limit=15'),
        apiFetch('/api/ai/config'),
      ]);
      if (colRes.ok) {
        const colData = await colRes.json();
        if (Array.isArray(colData)) setCollections(colData);
      }
      if (bmRes.ok) {
        const serverBms = await bmRes.json();
        if (Array.isArray(serverBms) && serverBms.length > 0) {
          const mapped = serverBms.filter((item) => item && item.id);
          if (mapped.length > 0) setBookmarks(mapped);
        } else if (!IS_STATIC_MODE) {
          try {
            const raw = localStorage.getItem('eduradar_bookmarks');
            const localList = raw ? JSON.parse(raw) : [];
            const ids = localList.map((d) => Number(d?.id)).filter((n) => Number.isFinite(n) && n > 0);
            if (ids.length > 0) {
              await apiFetch('/api/workspace/bookmarks/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ doc_ids: ids }),
              });
            }
          } catch {}
        }
      }
      if (notifRes.ok) {
        const nd = await notifRes.json();
        setUnreadAlertCount(Number(nd?.unread_count || 0));
      }
      if (aiRes.ok) {
        setAiConfig(await aiRes.json());
      }
    } catch {}
  }, []);

  const saveCollectConfig = useCallback(
    async (newCfg) => {
      if (IS_STATIC_MODE) {
        showStatus('GitHub Pages 배포에서는 GitHub Actions가 30분마다 자동 수집·갱신합니다.', 'info');
        return;
      }
      try {
        const res = await apiFetch('/api/autosave/config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newCfg),
        });
        if (res.ok) {
          const updated = await res.json();
          setCollectConfig((prev) => ({ ...(prev || {}), ...updated }));
          showStatus(
            updated.enabled
              ? `자동 수집 설정을 저장했습니다 (${updated.interval_minutes}분 간격).`
              : '자동 수집을 껐습니다.',
            'success'
          );
        }
      } catch {
        showStatus('수집 설정을 저장하지 못했습니다.', 'error');
      }
    },
    [showStatus]
  );

  const openPolicyById = useCallback(
    async (docId) => {
      const bmEntry = bookmarks.find((d) => d.id === docId);
      const cached =
        documents.find((d) => d.id === docId) ||
        allDocuments.find((d) => d.id === docId) ||
        bmEntry;
      if (cached) {
        setSelectedPolicy(bmEntry?.workspace ? { ...cached, workspace: bmEntry.workspace } : cached);
      }
      try {
        const res = await apiFetch(`/api/documents/${docId}`);
        if (res.ok) {
          const detail = await res.json();
          setSelectedPolicy(bmEntry?.workspace ? { ...detail, workspace: bmEntry.workspace } : detail);
        } else if (!cached) {
          showStatus('정책 상세 내용을 불러오지 못했습니다.', 'error');
        }
      } catch {
        if (!cached) showStatus('정책 상세 조회 중 오류가 발생했습니다.', 'error');
      }
    },
    [documents, allDocuments, bookmarks, showStatus]
  );

  const openPolicyDetail = useCallback(
    (doc, fallbackId = null) => {
      if (!doc && fallbackId) {
        openPolicyById(fallbackId);
        return;
      }
      if (!doc) return;
      const bmEntry = bookmarks.find((d) => d.id === doc.id);
      const enriched = bmEntry?.workspace ? { ...doc, workspace: bmEntry.workspace } : doc;
      setSelectedPolicy(enriched);
      if (doc.story_peer_count > 0 && !doc.related_story_docs) {
        openPolicyById(doc.id);
      }
    },
    [bookmarks, openPolicyById]
  );

  // URL 쿼리 파라미터 딥링크 동기화 (replaceState)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams();
    if (activeView && activeView !== 'ops') sp.set('view', activeView);
    if (mapMode && mapMode !== 'korea') sp.set('map', mapMode);
    if (selectedCategory !== '전체') sp.set('category', selectedCategory);
    if (selectedDocType !== '전체') sp.set('doc_type', selectedDocType);
    if (selectedRegion !== '전체') sp.set('region', selectedRegion);
    if (selectedSchoolLevel !== '전체') sp.set('school_level', selectedSchoolLevel);
    if (selectedImpactLevel !== '전체') sp.set('impact', selectedImpactLevel);
    if (selectedDaysAgo) sp.set('days', String(selectedDaysAgo));
    if (sortOrder && sortOrder !== 'latest') sp.set('sort', sortOrder);
    if (debouncedSearchQuery.trim()) sp.set('q', debouncedSearchQuery.trim());
    if (selectedPolicy?.id) sp.set('doc', String(selectedPolicy.id));
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (window.location.search !== (qs ? `?${qs}` : '')) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [
    activeView,
    mapMode,
    selectedCategory,
    selectedDocType,
    selectedRegion,
    selectedSchoolLevel,
    selectedImpactLevel,
    selectedDaysAgo,
    sortOrder,
    debouncedSearchQuery,
    selectedPolicy?.id,
  ]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = readInitialUrlParams();
      setActiveView(parsed.view);
      setMapMode(parsed.mapMode);
      setSelectedCategory(parsed.category);
      setSelectedDocType(parsed.docType);
      setSelectedRegion(parsed.region);
      setSelectedSchoolLevel(parsed.schoolLevel);
      setSelectedImpactLevel(parsed.impactLevel);
      setSelectedDaysAgo(parsed.daysAgo);
      setSortOrder(parsed.sortOrder);
      setSearchQuery(parsed.searchQuery);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchStats();
      fetchReports();
      fetchCollectConfig();
      fetchWorkspaceAndAlerts();
      if (initialUrl.docId) {
        openPolicyById(initialUrl.docId);
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchStats, fetchReports, fetchCollectConfig, fetchWorkspaceAndAlerts]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchMapSnapshot();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchMapSnapshot]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchDocuments();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchDocuments]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchTrends();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchTrends]);

  const sseCallbacksRef = useRef({
    fetchStats,
    fetchDocuments,
    fetchMapSnapshot,
    fetchTrends,
    fetchCollectConfig,
    showStatus,
    playCue,
  });

  useEffect(() => {
    sseCallbacksRef.current = {
      fetchStats,
      fetchDocuments,
      fetchMapSnapshot,
      fetchTrends,
      fetchCollectConfig,
      showStatus,
      playCue,
    };
  }, [fetchStats, fetchDocuments, fetchMapSnapshot, fetchTrends, fetchCollectConfig, showStatus, playCue]);

  // 실시간 SSE 스트림 → 상황실 지도 펄스 & 42채널 LED & 인텔 티커 직결
  useEffect(() => {
    if (IS_STATIC_MODE || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`${API_BASE}/api/stream`);

    es.addEventListener('connected', (evt) => {
      sseConnectedRef.current = true;
      try {
        const data = JSON.parse(evt.data);
        setCollectConfig((prev) => ({ ...(prev || {}), ...data }));
        if (typeof data.running === 'boolean') setIsCollecting(data.running);
      } catch {}
    });

    es.onerror = () => {
      sseConnectedRef.current = false;
    };

    es.addEventListener('collection_started', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setIsCollecting(true);
        setScanningSource(null);
        setLiveProgress({ scanned: 0, total: data.total_sources || 42, added: 0 });
      } catch {}
    });

    es.addEventListener('collection_progress', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setLiveProgress((prev) => ({
          ...prev,
          scanned: data.scanned_sources || prev.scanned,
          total: data.total_sources || prev.total,
        }));
        if (data.last_source) {
          setScanningSource(data.last_source);
          const chMeta = resolveChannelMeta(data.last_source);
          if (chMeta?.coords) {
            setSsePulses((prev) => [
              ...prev.slice(-14),
              {
                coords: chMeta.coords,
                tone: data.status === 'error' ? 'alert' : 'cyan',
                bornAt: performance.now(),
                duration: 1.6,
                kind: 'sse',
              },
            ]);
          }
        }
      } catch {}
    });

    es.addEventListener('doc_saved', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (!data.document?.id) return;
        const doc = data.document;
        setLiveSavedCount((c) => c + 1);
        setLiveProgress((prev) => ({ ...prev, added: data.added_so_far || prev.added + 1 }));
        setLiveEvents((prev) => [
          {
            id: `${doc.id}-${Date.now()}`,
            title: doc.translated_title || doc.title,
            source_name: doc.source_name,
            region: doc.region,
            doc,
          },
          ...prev.slice(0, 11),
        ]);
        const chMeta = resolveChannelMeta(doc.source_name, doc.region);
        if (chMeta?.coords) {
          setSsePulses((prev) => [
            ...prev.slice(-14),
            {
              coords: chMeta.coords,
              tone: doc.impact_level === 'HIGH' ? 'alert' : 'signal',
              bornAt: performance.now(),
              duration: 2.2,
              kind: 'sse',
            },
          ]);
        }
        sseCallbacksRef.current.playCue('ping');
      } catch {}
    });

    es.addEventListener('collection_finished', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        const cbs = sseCallbacksRef.current;
        setIsCollecting(false);
        setScanningSource(null);
        cbs.fetchStats();
        cbs.fetchDocuments();
        cbs.fetchMapSnapshot();
        cbs.fetchTrends();
        cbs.fetchCollectConfig();
        if (data.added_count > 0) {
          cbs.showStatus(`수집 완료 — 새 자료 ${data.added_count}건을 상황실에 반영했습니다.`, 'success');
        } else {
          cbs.showStatus('수집 완료 — 신규 변동 자료가 없습니다.', 'info');
        }
      } catch {}
    });

    es.addEventListener('autosave_config_updated', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setCollectConfig((prev) => ({ ...(prev || {}), ...data }));
      } catch {}
    });

    es.addEventListener('watch_alert', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setUnreadAlertCount((c) => c + 1);
        const ruleName = data.rule_name || '관심 정책 알림';
        const docTitle = data.title || '새 정책 자료';
        sseCallbacksRef.current.showStatus(`[${ruleName}] ${docTitle}`, 'info');
        sseCallbacksRef.current.playCue('lock');
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(`K-EPASS · ${ruleName}`, { body: docTitle });
          } catch {}
        }
      } catch {}
    });

    return () => {
      sseConnectedRef.current = false;
      es.close();
    };
  }, []);

  const triggerCollection = async () => {
    if (IS_STATIC_MODE) {
      showStatus('GitHub Pages 배포는 GitHub Actions가 30분마다 42개 채널을 자동 수집·갱신합니다.', 'info');
      return;
    }
    if (isCollecting) return;
    setIsCollecting(true);
    showStatus('42개 채널 최신 교육정책 자료를 실시간 스캔합니다...', 'info');
    try {
      const res = await apiFetch('/api/collect?mock=false', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data.started === false) {
        showStatus(data.message || '이미 수집이 진행 중입니다.', 'info');
      }
      if (!sseConnectedRef.current) {
        const pollStatus = async () => {
          try {
            const stRes = await apiFetch('/api/collect/status');
            if (!stRes.ok) {
              setIsCollecting(false);
              return;
            }
            const st = await stRes.json();
            if (st.running) {
              setTimeout(pollStatus, 3000);
            } else {
              await Promise.all([
                fetchDocuments(),
                fetchMapSnapshot(),
                fetchTrends(),
                fetchStats(),
                fetchCollectConfig(),
              ]);
              setIsCollecting(false);
              showStatus(`수집 완료 (새 자료 ${st.added_count ?? 0}건)`, 'success');
            }
          } catch {
            setIsCollecting(false);
          }
        };
        setTimeout(pollStatus, 3000);
      }
    } catch {
      showStatus('수집 요청에 실패했습니다.', 'error');
      setIsCollecting(false);
    }
  };

  const triggerEnrichAttachments = useCallback(async () => {
    if (IS_STATIC_MODE) {
      showStatus('정적 배포 모드에서는 첨부 공문서 일괄 파싱을 지원하지 않습니다.', 'info');
      return null;
    }
    showStatus('첨부 공문서(HWPX/PDF/HWP/DOCX) 본문을 추출하고 있습니다...', 'info');
    try {
      const res = await apiFetch('/api/attachments/enrich?limit=20', { method: 'POST' });
      if (!res.ok) throw new Error('enrich failed');
      const data = await res.json();
      await Promise.all([fetchStats(), fetchDocuments(), fetchMapSnapshot(), fetchTrends()]);
      showStatus(
        `첨부 파싱 완료 — 탐색 ${data.scanned}건 중 ${data.parsed}건 본문 추출`,
        data.parsed > 0 ? 'success' : 'info'
      );
      return data;
    } catch {
      showStatus('첨부 공문서 파싱 중 오류가 발생했습니다.', 'error');
      return null;
    }
  }, [fetchStats, fetchDocuments, fetchMapSnapshot, fetchTrends, showStatus]);

  const triggerEnrichFulltext = useCallback(async () => {
    if (IS_STATIC_MODE) {
      showStatus('정적 배포 모드에서는 원문 일괄 보강을 지원하지 않습니다.', 'info');
      return null;
    }
    showStatus('원문 미수집 문서와 첨부 공문서를 일괄 보강하고 있습니다...', 'info');
    try {
      const res = await apiFetch('/api/documents/enrich-fulltext?limit=25&include_attachments=true', {
        method: 'POST',
      });
      if (!res.ok) throw new Error('fulltext enrich failed');
      const data = await res.json();
      await Promise.all([fetchStats(), fetchDocuments(), fetchTrends()]);
      showStatus(
        `원문 보강 완료 — 탐색 ${data.scanned}건 중 ${data.updated}건 갱신 (전문 승격 ${data.upgraded_to_full}건 · 첨부 ${data.parsed_attachments}건)`,
        data.updated > 0 ? 'success' : 'info'
      );
      return data;
    } catch {
      showStatus('원문·첨부 일괄 보강 중 오류가 발생했습니다.', 'error');
      return null;
    }
  }, [fetchStats, fetchDocuments, fetchTrends, showStatus]);

  const triggerGenerateReport = async (
    themeOrOptions = '전체 종합',
    daysAgoArg = null,
    docTypeArg = '전체',
    regionArg = '전체'
  ) => {
    const opts =
      themeOrOptions && typeof themeOrOptions === 'object'
        ? themeOrOptions
        : {
            theme: typeof themeOrOptions === 'string' ? themeOrOptions : '전체 종합',
            daysAgo: daysAgoArg,
            docType: docTypeArg,
            region: regionArg,
          };

    const safeTheme = typeof opts.theme === 'string' && opts.theme.trim() ? opts.theme.trim() : '전체 종합';
    setIsGenerating(true);
    showStatus(`'${safeTheme}' 보고서를 편찬하고 있습니다...`, 'info');
    try {
      const params = new URLSearchParams({ theme: safeTheme });
      if (opts.template) params.append('template', opts.template);
      if (opts.keyword) params.append('keyword', opts.keyword);
      if (opts.daysAgo) params.append('days_ago', String(opts.daysAgo));
      if (opts.dateFrom) params.append('date_from', opts.dateFrom);
      if (opts.dateTo) params.append('date_to', opts.dateTo);
      if (opts.docType && opts.docType !== '전체') params.append('doc_type', opts.docType);
      if (opts.region && opts.region !== '전체') params.append('region', opts.region);
      if (opts.schoolLevel && opts.schoolLevel !== '전체') params.append('school_level', opts.schoolLevel);
      if (opts.impactLevel && opts.impactLevel !== '전체') params.append('impact_level', opts.impactLevel);
      if (opts.collectionId) params.append('collection_id', String(opts.collectionId));
      if (Array.isArray(opts.sections) && opts.sections.length > 0) {
        params.append('sections', opts.sections.join(','));
      }
      if (opts.useLocalAi) params.append('use_local_ai', 'true');
      params.append('keyword_mode', keywordMode || 'policy');

      const res = await apiFetch(`/api/reports/generate?${params.toString()}`, {
        method: 'POST',
      });
      if (res.ok) {
        const newReport = await res.json();
        setSelectedReport(newReport);
        await fetchReports();
        navigateView('reports');
        showStatus('새 동향 보고서를 편찬했습니다.', 'success');
      } else {
        const errBody = await res.json().catch(() => null);
        showStatus(errBody?.detail || '선택한 조건으로 보고서를 만들지 못했습니다.', 'error');
      }
    } catch {
      showStatus('보고서 작성 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateBookmarkReport = useCallback(async () => {
    if (!bookmarks.length) {
      showStatus('먼저 정책 자료를 저장(북마크)해주세요.', 'info');
      return;
    }
    setIsGenerating(true);
    showStatus(`저장한 자료 ${bookmarks.length}건으로 실무 검토 보고서를 편찬하고 있습니다...`, 'info');
    try {
      const ids = bookmarks.map((b) => b.id).join(',');
      const params = new URLSearchParams({
        theme: `내 관심 자료 실무 검토 (${bookmarks.length}건)`,
        template: 'workspace_review',
        doc_ids: ids,
      });
      const res = await apiFetch(`/api/reports/generate?${params.toString()}`, { method: 'POST' });
      if (res.ok) {
        const newReport = await res.json();
        setSelectedReport(newReport);
        await fetchReports();
        navigateView('reports');
        showStatus('저장한 자료로 실무 검토 보고서를 편찬했습니다.', 'success');
      } else {
        showStatus('맞춤 보고서 편찬에 실패했습니다.', 'error');
      }
    } catch {
      showStatus('맞춤 보고서 편찬 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsGenerating(false);
    }
  }, [bookmarks, fetchReports, navigateView, showStatus]);

  const handleUpdateReport = useCallback(
    async (reportId, payload) => {
      try {
        const res = await apiFetch(`/api/reports/${reportId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          showStatus('보고서를 수정하지 못했습니다.', 'error');
          return false;
        }
        const updated = await res.json();
        setSelectedReport(updated);
        setReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)));
        showStatus('보고서 내용을 저장했습니다.', 'success');
        return true;
      } catch {
        showStatus('보고서 수정 중 오류가 발생했습니다.', 'error');
        return false;
      }
    },
    [showStatus]
  );

  const handleDeleteReport = useCallback(
    async (reportId) => {
      try {
        const res = await apiFetch(`/api/reports/${reportId}`, { method: 'DELETE' });
        if (!res.ok) {
          showStatus('보고서를 삭제하지 못했습니다.', 'error');
          return;
        }
        setReports((prev) => {
          const next = prev.filter((r) => r.id !== reportId);
          setSelectedReport((curr) => (curr && curr.id === reportId ? next[0] || null : curr));
          return next;
        });
        showStatus('보고서를 삭제했습니다.', 'info');
      } catch {
        showStatus('보고서 삭제 중 오류가 발생했습니다.', 'error');
      }
    },
    [showStatus]
  );

  const handleResetFilters = useCallback(() => {
    setSelectedCategory('전체');
    setSelectedDocType('전체');
    setSelectedRegion('전체');
    setSelectedSchoolLevel('전체');
    setSelectedImpactLevel('전체');
    setSelectedDaysAgo(null);
    setSelectedFacet('all');
    setSortOrder('latest');
    setSearchQuery('');
    setOnlyBookmarked(false);
    scrollToTop();
  }, [scrollToTop]);

  const handleLogoClick = useCallback(() => {
    setMapFullscreen(false);
    setMapMode('korea');
    navigateView('ops');
    handleResetFilters();
  }, [navigateView, handleResetFilters]);

  const handleFocusRegionFromConsole = useCallback(
    (regVal) => {
      if (isGlobalRegion(regVal)) {
        setMapMode((prev) => (prev === 'korea' ? 'world' : prev));
      } else {
        setMapMode('korea');
      }
      setSelectedRegion(regVal);
      navigateView('ops');
    },
    [navigateView]
  );

  return (
    <TooltipProvider>
      <div className="min-h-[100dvh] flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <CommandBar
          activeView={activeView}
          setActiveView={navigateView}
          onLogoClick={handleLogoClick}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onOpenCommand={() => setIsCommandOpen(true)}
          isCollecting={isCollecting}
          liveProgress={liveProgress}
          theme={theme}
          toggleTheme={toggleTheme}
          autoCollectEnabled={collectConfig ? Boolean(collectConfig.enabled) : true}
          liveSavedCount={liveSavedCount}
          onOpenCollect={() => setIsCollectModalOpen(true)}
          unreadAlertCount={unreadAlertCount}
          onOpenWatch={() => {
            setWatchInitialRegion(null);
            setIsWatchModalOpen(true);
          }}
          onOpenAi={() => {
            setAiInitialQuestion('');
            setIsAiModalOpen(true);
          }}
          motionPaused={motionPaused}
          onToggleMotion={toggleMotionPaused}
          sfxEnabled={sfxEnabled}
          onToggleSfx={toggleSfx}
          isMobile={isMobile}
        />

        <main
          ref={mainRef}
          tabIndex={-1}
          className="app-main mt-[var(--header-height)] flex w-full flex-1 justify-center outline-none"
        >
          {activeView === 'ops' ? (
            <OpsCenterView
              theme={theme}
              shouldAnimate={shouldAnimate}
              motionPaused={motionPaused}
              mapMode={mapMode}
              onChangeMapMode={setMapMode}
              documents={documents}
              allDocuments={allDocuments}
              bookmarks={bookmarks}
              trends={trends}
              stats={stats}
              liveEvents={liveEvents}
              ssePulses={ssePulses}
              scanningSource={scanningSource}
              liveSavedCount={liveSavedCount}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              selectedDocType={selectedDocType}
              setSelectedDocType={setSelectedDocType}
              selectedRegion={selectedRegion}
              setSelectedRegion={setSelectedRegion}
              selectedImpactLevel={selectedImpactLevel}
              setSelectedImpactLevel={setSelectedImpactLevel}
              selectedDaysAgo={selectedDaysAgo}
              setSelectedDaysAgo={setSelectedDaysAgo}
              leftCollapsed={leftDockCollapsed}
              setLeftCollapsed={setLeftDockCollapsed}
              rightCollapsed={rightDockCollapsed}
              setRightCollapsed={setRightDockCollapsed}
              mapFullscreen={mapFullscreen}
              setMapFullscreen={setMapFullscreen}
              onOpenPolicy={openPolicyDetail}
              onToggleBookmark={toggleBookmark}
              onOpenCollect={() => setIsCollectModalOpen(true)}
              onNavigateView={navigateView}
              onJumpToGraph={() => {
                setAnalyticsJump((prev) => ({
                  tab: 'overview',
                  viz: 'graph',
                  region: null,
                  nonce: prev.nonce + 1,
                }));
                navigateView('trends');
              }}
              onJumpToCompare={(tabMode, reg) => {
                setAnalyticsJump((prev) => ({
                  tab: tabMode,
                  viz: null,
                  region: reg,
                  nonce: prev.nonce + 1,
                }));
                navigateView('trends');
              }}
              onGenerateRegionReport={(reg) => {
                const targetReg = isGlobalRegion(reg) ? '해외' : reg;
                triggerGenerateReport(
                  selectedCategory !== '전체' ? selectedCategory : '전체 종합',
                  selectedDaysAgo,
                  selectedDocType,
                  targetReg
                );
              }}
              onOpenWatchWithRegion={(reg) => {
                setWatchInitialRegion(isGlobalRegion(reg) ? '해외' : reg);
                setIsWatchModalOpen(true);
              }}
              onFilterByKeyword={(kw) => {
                setOnlyBookmarked(false);
                setSearchQuery(kw);
                navigateView('feed');
              }}
              playCue={playCue}
            />
          ) : (
            <div className="workspace-container flex w-full max-w-[var(--container-max-width)] flex-col gap-5 px-3.5 pt-4 pb-24 sm:px-6 sm:pt-5 sm:pb-16">
              {activeView === 'feed' && (
                <PolicyFeedView
                  documents={documents}
                  loadingDocs={loadingDocs}
                  loadingMoreDocs={loadingMoreDocs}
                  hasMoreDocs={hasMoreDocs}
                  totalDocsCount={totalDocsCount}
                  fts5Used={fts5Used}
                  onLoadMore={loadMoreDocuments}
                  bookmarks={bookmarks}
                  onlyBookmarked={onlyBookmarked}
                  setOnlyBookmarked={setOnlyBookmarked}
                  toggleBookmark={toggleBookmark}
                  clearAllBookmarks={() => setIsClearBookmarksOpen(true)}
                  onOpenDetail={openPolicyDetail}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  selectedCategory={selectedCategory}
                  setSelectedCategory={setSelectedCategory}
                  selectedDocType={selectedDocType}
                  setSelectedDocType={setSelectedDocType}
                  selectedRegion={selectedRegion}
                  setSelectedRegion={setSelectedRegion}
                  selectedSchoolLevel={selectedSchoolLevel}
                  setSelectedSchoolLevel={setSelectedSchoolLevel}
                  selectedImpactLevel={selectedImpactLevel}
                  setSelectedImpactLevel={setSelectedImpactLevel}
                  selectedDaysAgo={selectedDaysAgo}
                  setSelectedDaysAgo={setSelectedDaysAgo}
                  sortOrder={sortOrder}
                  setSortOrder={setSortOrder}
                  docTypeCounts={stats?.doc_types || {}}
                  categoryCounts={stats?.categories || {}}
                  totalStatsCount={stats?.total_count}
                  onResetFilters={handleResetFilters}
                  onExportCSV={exportListToCSV}
                />
              )}

              {activeView === 'trends' && (
                <Suspense fallback={<InsightsSkeleton />}>
                  <InsightsView
                    trends={trends}
                    theme={theme}
                    loading={loadingTrends}
                    searchQuery={searchQuery}
                    setSearchQuery={setSearchQuery}
                    selectedCategory={selectedCategory}
                    setSelectedCategory={setSelectedCategory}
                    selectedDocType={selectedDocType}
                    setSelectedDocType={setSelectedDocType}
                    selectedRegion={selectedRegion}
                    setSelectedRegion={setSelectedRegion}
                    selectedSchoolLevel={selectedSchoolLevel}
                    setSelectedSchoolLevel={setSelectedSchoolLevel}
                    selectedImpactLevel={selectedImpactLevel}
                    setSelectedImpactLevel={setSelectedImpactLevel}
                    selectedDaysAgo={selectedDaysAgo}
                    setSelectedDaysAgo={setSelectedDaysAgo}
                    minEdge={graphMinEdge}
                    setMinEdge={setGraphMinEdge}
                    graphTopN={graphTopN}
                    setGraphTopN={setGraphTopN}
                    includeGraphDocs={includeGraphDocs}
                    setIncludeGraphDocs={setIncludeGraphDocs}
                    keywordMode={keywordMode}
                    setKeywordMode={setKeywordMode}
                    selectedFacet={selectedFacet}
                    setSelectedFacet={setSelectedFacet}
                    onResetFilters={handleResetFilters}
                    onOpenPolicyById={openPolicyById}
                    initialStudioTab={analyticsJump.tab}
                    initialVizMode={analyticsJump.viz}
                    initialPickedRegion={analyticsJump.region}
                    onFilterFeedByKeyword={(kw) => {
                      setOnlyBookmarked(false);
                      setSearchQuery(kw);
                      navigateView('feed');
                    }}
                    onFilterFeedByCategory={(cat) => {
                      setOnlyBookmarked(false);
                      setSelectedCategory(cat);
                      navigateView('feed');
                    }}
                    onFilterFeedByRegion={(reg) => {
                      setOnlyBookmarked(false);
                      setSelectedRegion(
                        reg.startsWith('해외') || reg.startsWith('국제기구') ? '해외' : reg
                      );
                      navigateView('feed');
                    }}
                    onFilterFeedByRegionCategory={(reg, cat) => {
                      setOnlyBookmarked(false);
                      setSelectedRegion(
                        reg.startsWith('해외') || reg.startsWith('국제기구') ? '해외' : reg
                      );
                      setSelectedCategory(cat || '전체');
                      navigateView('feed');
                    }}
                  />
                </Suspense>
              )}

              {activeView === 'reports' && (
                <Suspense fallback={<PolicyCardSkeleton count={3} />}>
                  <ReportsView
                    reports={reports}
                    selectedReport={selectedReport}
                    setSelectedReport={setSelectedReport}
                    onGenerateReport={triggerGenerateReport}
                    onGenerateBookmarkReport={handleGenerateBookmarkReport}
                    onUpdateReport={handleUpdateReport}
                    onDeleteReport={handleDeleteReport}
                    bookmarksCount={bookmarks.length}
                    bookmarks={bookmarks}
                    collections={collections}
                    aiConfig={aiConfig}
                    onOpenPolicyById={openPolicyById}
                    isGenerating={isGenerating}
                    activeOpsFilters={{
                      category: selectedCategory,
                      docType: selectedDocType,
                      region: selectedRegion,
                      schoolLevel: selectedSchoolLevel,
                      impactLevel: selectedImpactLevel,
                      keyword: searchQuery,
                      daysAgo: selectedDaysAgo,
                    }}
                  />
                </Suspense>
              )}
            </div>
          )}
        </main>

        {/* 하단 실시간 인텔리전스 속보 티커 (데스크톱) */}
        <LiveIntelTicker
          documents={allDocuments.length > 0 ? allDocuments : documents}
          trends={trends}
          liveEvents={liveEvents}
          motionPaused={motionPaused}
          onOpenPolicy={openPolicyDetail}
          onSelectKeyword={(kw) => {
            setOnlyBookmarked(false);
            setSearchQuery(kw);
            navigateView('feed');
          }}
        />

        {/* 모바일 하단 4모드 내비게이션 */}
        {isMobile && <BottomMobileNav activeView={activeView} setActiveView={navigateView} />}

        {/* 맨 위로 이동 플로팅 버튼 */}
        {activeView !== 'ops' && (
          <AppTooltip content="맨 위로 이동" side="left">
            <button
              type="button"
              onClick={scrollToTop}
              aria-label="맨 위로 이동"
              className={cn(
                'scroll-top-btn fixed right-4 bottom-20 md:right-6 md:bottom-11 z-[90]',
                'flex h-9.5 w-9.5 items-center justify-center rounded-full',
                'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)]',
                'transition-all duration-200 hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--text-inverse)]',
                showScrollTop
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 translate-y-2 pointer-events-none'
              )}
            >
              <ArrowUp size={15} />
            </button>
          </AppTooltip>
        )}

        {/* 글로벌 ⌘K J.A.R.V.I.S. 커맨드 콘솔 */}
        {isCommandOpen && (
          <Suspense fallback={null}>
            <CommandPalette
              open={isCommandOpen}
              onOpenChange={setIsCommandOpen}
              documents={allDocuments.length > 0 ? allDocuments : documents}
              theme={theme}
              themePref={themePref}
              onSetThemePref={setThemePref}
              onNavigateView={navigateView}
              onChangeMapMode={setMapMode}
              onFocusRegion={handleFocusRegionFromConsole}
              onSelectCategory={(cat) => {
                setOnlyBookmarked(false);
                setSelectedCategory(cat);
              }}
              onApplySearch={(q) => {
                setOnlyBookmarked(false);
                setSearchQuery(q);
                navigateView('feed');
              }}
              onOpenPolicy={(doc) => openPolicyDetail(doc)}
              onOpenCollect={() => setIsCollectModalOpen(true)}
              onOpenAi={(q = '') => {
                setAiInitialQuestion(q);
                setIsAiModalOpen(true);
              }}
              onOpenWatch={() => {
                setWatchInitialRegion(null);
                setIsWatchModalOpen(true);
              }}
              onResetFilters={handleResetFilters}
              onToggleBookmarks={() => {
                setOnlyBookmarked(true);
                navigateView('feed');
              }}
              motionPaused={motionPaused}
              onToggleMotion={toggleMotionPaused}
            />
          </Suspense>
        )}

        {/* 전술 정책 브리핑 상세 슬라이드 시트 */}
        <PolicyDetailModal
          policy={selectedPolicy}
          onClose={() => setSelectedPolicy(null)}
          isBookmarked={
            selectedPolicy ? bookmarks.some((b) => b.id === selectedPolicy.id) : false
          }
          onToggleBookmark={toggleBookmark}
          onOpenPolicyById={openPolicyById}
          onUpdatePolicy={handleUpdatePolicy}
          collections={collections}
          aiConfig={aiConfig}
          onSaveWorkspaceNote={handleSaveWorkspaceNote}
          onNotify={showStatus}
        />

        {/* 맞춤 정책 감시 & 실시간 경보 센터 */}
        {isWatchModalOpen && (
          <Suspense fallback={null}>
            <WatchModal
              key={watchInitialRegion || 'default-watch'}
              isOpen={isWatchModalOpen}
              onClose={() => {
                setIsWatchModalOpen(false);
                setWatchInitialRegion(null);
              }}
              onOpenPolicyById={(id) => {
                setIsWatchModalOpen(false);
                openPolicyById(id);
              }}
              onNotificationsChanged={setUnreadAlertCount}
              onNotify={showStatus}
              initialRegion={watchInitialRegion}
            />
          </Suspense>
        )}

        {/* 로컬 AI 코파일럿 & MCP 연동 센터 */}
        {isAiModalOpen && (
          <Suspense fallback={null}>
            <AiAssistantModal
              key={aiInitialQuestion || 'default-ai'}
              isOpen={isAiModalOpen}
              onClose={() => {
                setIsAiModalOpen(false);
                setAiInitialQuestion('');
              }}
              onOpenPolicyById={(id) => {
                setIsAiModalOpen(false);
                openPolicyById(id);
              }}
              onConfigChanged={setAiConfig}
              onNotify={showStatus}
              initialQuestion={aiInitialQuestion}
            />
          </Suspense>
        )}

        {/* 자료 수집 제어 센터 */}
        {isCollectModalOpen && (
          <Suspense fallback={null}>
            <CollectModal
              isOpen={isCollectModalOpen}
              onClose={() => setIsCollectModalOpen(false)}
              config={collectConfig}
              onSaveConfig={saveCollectConfig}
              onCollectNow={triggerCollection}
              onEnrichAttachments={triggerEnrichAttachments}
              onEnrichFulltext={triggerEnrichFulltext}
              isCollecting={isCollecting}
              liveProgress={liveProgress}
              stats={stats}
            />
          </Suspense>
        )}

        {/* 저장한 자료 전체 비우기 확인 AlertDialog */}
        <AppAlertDialog
          open={isClearBookmarksOpen}
          onOpenChange={setIsClearBookmarksOpen}
          title="저장한 자료를 모두 비우시겠습니까?"
          description={`현재 북마크된 ${bookmarks.length}건의 정책 목록이 브라우저에서 삭제됩니다. 원본 정책 자료는 삭제되지 않습니다.`}
          confirmLabel="전체 비우기"
          cancelLabel="취소"
          danger
          onConfirm={confirmClearAllBookmarks}
        />

        {/* Sonner 스택형 토스트 알림 */}
        <Toaster
          theme={theme}
          position="bottom-center"
          richColors
          offset={isMobile ? 74 : 40}
          toastOptions={{
            style: {
              fontFamily: 'var(--font-sans)',
              borderRadius: '11px',
            },
          }}
        />
      </div>
    </TooltipProvider>
  );
}
