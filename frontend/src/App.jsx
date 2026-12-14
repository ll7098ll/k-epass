import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Toaster, toast } from 'sonner';
import { ArrowUp } from 'lucide-react';

import TopHeader from './components/layout/TopHeader';
import BottomMobileNav from './components/layout/BottomMobileNav';
import PolicyFeedView from './components/feed/PolicyFeedView';
import PolicyDetailModal from './components/feed/PolicyDetailModal';
import { TooltipProvider, AppTooltip } from './components/ui/Tooltip';
import { AppAlertDialog } from './components/ui/Dialog';
import { InsightsSkeleton, PolicyCardSkeleton } from './components/ui/Skeleton';
import { API_BASE, IS_STATIC_MODE, apiFetch } from './api/client';
import { cn } from './lib/cn';

const CommandPalette = lazy(() => import('./components/layout/CommandPalette'));
const InsightsView = lazy(() => import('./components/analytics/InsightsView'));
const ReportsView = lazy(() => import('./components/panels/ReportsView'));
const CollectModal = lazy(() => import('./components/panels/CollectModal'));

function runWithViewTransition(callback) {
  if (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    document.startViewTransition(callback);
  } else {
    callback();
  }
}

export default function App() {
  // 1. 라이트/다크 테마 (기존 저장 키 호환 유지)
  const [theme, setTheme] = useState(() => localStorage.getItem('eduradar_theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('eduradar_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    runWithViewTransition(() => {
      setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
    });
  }, []);

  // 2. 모바일 뷰포트 감지
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 3. 3탭 구조 ('feed' 기본 | 'trends' | 'reports')
  const [activeView, setActiveView] = useState('feed');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);

  // 4. 모달 & 커맨드 팔레트 상태
  const [selectedPolicy, setSelectedPolicy] = useState(null);
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isClearBookmarksOpen, setIsClearBookmarksOpen] = useState(false);

  // 글로벌 ⌘K / Ctrl+K 단축키
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 5. 수집 상태
  const [collectConfig, setCollectConfig] = useState(null);
  const [liveProgress, setLiveProgress] = useState({ scanned: 0, total: 42, added: 0 });
  const [liveSavedCount, setLiveSavedCount] = useState(0);

  // 6. 데이터 상태
  const [documents, setDocuments] = useState([]);
  const [trends, setTrends] = useState(null);
  const [reports, setReports] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedReport, setSelectedReport] = useState(null);

  // 7. 저장한 자료 (기존 저장 키 호환 유지)
  const [bookmarks, setBookmarks] = useState(() => {
    try {
      const saved = localStorage.getItem('eduradar_bookmarks');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('eduradar_bookmarks', JSON.stringify(bookmarks));
  }, [bookmarks]);

  // 8. 검색 & 필터 상태
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('전체');
  const [selectedDocType, setSelectedDocType] = useState('전체');
  const [selectedRegion, setSelectedRegion] = useState('전체');
  const [selectedDaysAgo, setSelectedDaysAgo] = useState(null);
  const [sortOrder, setSortOrder] = useState('latest');
  const [graphMinEdge, setGraphMinEdge] = useState(1);
  const [graphTopN, setGraphTopN] = useState(90);
  const [includeGraphDocs, setIncludeGraphDocs] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery), 260);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // 9. 로딩 & 알림 상태
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const docsAbortRef = useRef(null);
  const trendsAbortRef = useRef(null);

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
      runWithViewTransition(() => {
        setActiveView(nextView);
      });
      scrollToTop();
    },
    [activeView, scrollToTop]
  );

  const showStatus = useCallback((msg, type = 'info') => {
    if (type === 'success') toast.success(msg);
    else if (type === 'error') toast.error(msg);
    else toast(msg);
  }, []);

  const toggleBookmark = useCallback(
    (doc) => {
      setBookmarks((prev) => {
        const exists = prev.some((b) => b.id === doc.id);
        if (exists) {
          showStatus('저장한 자료에서 해제했습니다.', 'info');
          return prev.filter((b) => b.id !== doc.id);
        }
        showStatus('자료를 저장했습니다.', 'success');
        return [doc, ...prev];
      });
    },
    [showStatus]
  );

  const confirmClearAllBookmarks = useCallback(() => {
    setBookmarks([]);
    setOnlyBookmarked(false);
    showStatus('저장한 자료를 모두 비웠습니다.', 'info');
  }, [showStatus]);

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

  const fetchDocuments = useCallback(async () => {
    if (docsAbortRef.current) docsAbortRef.current.abort();
    const controller = new AbortController();
    docsAbortRef.current = controller;

    setLoadingDocs(true);
    try {
      const params = new URLSearchParams();
      if (selectedCategory !== '전체') params.append('category', selectedCategory);
      if (selectedDocType !== '전체') params.append('doc_type', selectedDocType);
      if (selectedRegion !== '전체') params.append('region', selectedRegion);
      if (selectedDaysAgo) params.append('days_ago', String(selectedDaysAgo));
      if (sortOrder) params.append('sort_by', sortOrder);
      if (debouncedSearchQuery.trim()) params.append('search', debouncedSearchQuery.trim());
      params.append('limit', '80');

      const res = await apiFetch(`/api/documents?${params.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        setDocuments(await res.json());
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error('문서 목록 조회 실패', err);
      showStatus('정책 목록을 불러오지 못했습니다.', 'error');
    } finally {
      if (docsAbortRef.current === controller) setLoadingDocs(false);
    }
  }, [
    selectedCategory,
    selectedDocType,
    selectedRegion,
    selectedDaysAgo,
    sortOrder,
    debouncedSearchQuery,
    showStatus,
  ]);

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
      if (selectedDaysAgo) params.append('days_ago', String(selectedDaysAgo));
      if (debouncedSearchQuery.trim()) params.append('search', debouncedSearchQuery.trim());
      params.append('top_n', String(graphTopN));
      params.append('min_edge', String(graphMinEdge));
      if (includeGraphDocs) params.append('include_docs', 'true');

      const res = await apiFetch(`/api/analytics/insights?${params.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        setTrends(await res.json());
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error('동향 조회 실패', err);
    } finally {
      if (trendsAbortRef.current === controller) setLoadingTrends(false);
    }
  }, [
    selectedCategory,
    selectedDocType,
    selectedRegion,
    selectedDaysAgo,
    debouncedSearchQuery,
    graphMinEdge,
    graphTopN,
    includeGraphDocs,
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
      const cached = documents.find((d) => d.id === docId) || bookmarks.find((d) => d.id === docId);
      if (cached) {
        setSelectedPolicy(cached);
        return;
      }
      try {
        const res = await apiFetch(`/api/documents/${docId}`);
        if (res.ok) {
          setSelectedPolicy(await res.json());
        } else {
          showStatus('정책 상세 내용을 불러오지 못했습니다.', 'error');
        }
      } catch {
        showStatus('정책 상세 조회 중 오류가 발생했습니다.', 'error');
      }
    },
    [documents, bookmarks, showStatus]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchStats();
      fetchReports();
      fetchCollectConfig();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchStats, fetchReports, fetchCollectConfig]);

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

  // 백그라운드 수집 실시간 SSE 반영 (정적 GitHub Pages 모드에서는 비활성화)
  useEffect(() => {
    if (IS_STATIC_MODE || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`${API_BASE}/api/stream`);

    es.addEventListener('connected', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setCollectConfig((prev) => ({ ...(prev || {}), ...data }));
        if (typeof data.running === 'boolean') setIsCollecting(data.running);
      } catch {}
    });

    es.addEventListener('collection_started', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setIsCollecting(true);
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
      } catch {}
    });

    es.addEventListener('doc_saved', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (!data.document?.id) return;
        setLiveSavedCount((c) => c + 1);
        setLiveProgress((prev) => ({ ...prev, added: data.added_so_far || prev.added + 1 }));
      } catch {}
    });

    es.addEventListener('collection_finished', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setIsCollecting(false);
        fetchStats();
        fetchDocuments();
        fetchTrends();
        fetchCollectConfig();
        if (data.added_count > 0) {
          showStatus(`새 자료 ${data.added_count}건을 반영했습니다.`, 'success');
        }
      } catch {}
    });

    es.addEventListener('autosave_config_updated', (evt) => {
      try {
        const data = JSON.parse(evt.data);
        setCollectConfig((prev) => ({ ...(prev || {}), ...data }));
      } catch {}
    });

    return () => es.close();
  }, [fetchStats, fetchDocuments, fetchTrends, fetchCollectConfig, showStatus]);

  const triggerCollection = async () => {
    if (IS_STATIC_MODE) {
      showStatus('GitHub Pages 배포는 GitHub Actions가 30분마다 42개 채널을 자동 수집·갱신합니다.', 'info');
      return;
    }
    if (isCollecting) return;
    setIsCollecting(true);
    showStatus('최신 교육정책 자료를 가져오고 있습니다...', 'info');
    try {
      const res = await apiFetch('/api/collect?mock=false', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data.started === false) {
        showStatus(data.message || '이미 수집이 진행 중입니다.', 'info');
      }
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
            await Promise.all([fetchDocuments(), fetchTrends(), fetchStats()]);
            setIsCollecting(false);
            showStatus(`수집 완료 (새 자료 ${st.added_count ?? 0}건)`, 'success');
          }
        } catch {
          setIsCollecting(false);
        }
      };
      setTimeout(pollStatus, 3000);
    } catch {
      showStatus('수집 요청에 실패했습니다.', 'error');
      setIsCollecting(false);
    }
  };

  const triggerGenerateReport = async (themeName = '전체 종합', daysAgo = null) => {
    setIsGenerating(true);
    const safeTheme = typeof themeName === 'string' ? themeName : '전체 종합';
    showStatus(`'${safeTheme}' 보고서를 작성하고 있습니다...`, 'info');
    try {
      const params = new URLSearchParams({ theme: safeTheme });
      if (daysAgo) params.append('days_ago', String(daysAgo));
      const res = await apiFetch(`/api/reports/generate?${params.toString()}`, {
        method: 'POST',
      });
      if (res.ok) {
        const newReport = await res.json();
        setSelectedReport(newReport);
        await fetchReports();
        navigateView('reports');
        showStatus('새 보고서를 만들었습니다.', 'success');
      } else {
        showStatus('보고서를 만들지 못했습니다.', 'error');
      }
    } catch {
      showStatus('보고서 작성 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleResetFilters = useCallback(() => {
    setSelectedCategory('전체');
    setSelectedDocType('전체');
    setSelectedRegion('전체');
    setSelectedDaysAgo(null);
    setSearchQuery('');
    setOnlyBookmarked(false);
    scrollToTop();
  }, [scrollToTop]);

  const handleLogoClick = useCallback(() => {
    navigateView('feed');
    handleResetFilters();
  }, [navigateView, handleResetFilters]);

  return (
    <TooltipProvider>
      <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
          <TopHeader
            activeView={activeView}
            setActiveView={navigateView}
            onLogoClick={handleLogoClick}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onOpenCommand={() => setIsCommandOpen(true)}
            isCollecting={isCollecting}
            theme={theme}
            toggleTheme={toggleTheme}
            autoCollectEnabled={collectConfig ? Boolean(collectConfig.enabled) : true}
            liveSavedCount={liveSavedCount}
            onOpenCollect={() => setIsCollectModalOpen(true)}
            isMobile={isMobile}
          />

          <main className="app-main mt-[var(--header-height)] flex w-full flex-1 justify-center">
            <div className="workspace-container flex w-full max-w-[var(--container-max-width)] flex-col gap-5 px-3.5 pt-4 pb-22 sm:px-6 sm:pt-6 sm:pb-16">
              {activeView === 'feed' && (
                <PolicyFeedView
                  documents={documents}
                  loadingDocs={loadingDocs}
                  bookmarks={bookmarks}
                  onlyBookmarked={onlyBookmarked}
                  setOnlyBookmarked={setOnlyBookmarked}
                  toggleBookmark={toggleBookmark}
                  clearAllBookmarks={() => setIsClearBookmarksOpen(true)}
                  onOpenDetail={(doc) => setSelectedPolicy(doc)}
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  selectedCategory={selectedCategory}
                  setSelectedCategory={setSelectedCategory}
                  selectedDocType={selectedDocType}
                  setSelectedDocType={setSelectedDocType}
                  selectedRegion={selectedRegion}
                  setSelectedRegion={setSelectedRegion}
                  selectedDaysAgo={selectedDaysAgo}
                  setSelectedDaysAgo={setSelectedDaysAgo}
                  sortOrder={sortOrder}
                  setSortOrder={setSortOrder}
                  docTypeCounts={stats?.doc_types || {}}
                  categoryCounts={stats?.categories || {}}
                  totalStatsCount={stats?.total_documents}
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
                    selectedCategory={selectedCategory}
                    setSelectedCategory={setSelectedCategory}
                    selectedDocType={selectedDocType}
                    setSelectedDocType={setSelectedDocType}
                    selectedRegion={selectedRegion}
                    setSelectedRegion={setSelectedRegion}
                    selectedDaysAgo={selectedDaysAgo}
                    setSelectedDaysAgo={setSelectedDaysAgo}
                    minEdge={graphMinEdge}
                    setMinEdge={setGraphMinEdge}
                    graphTopN={graphTopN}
                    setGraphTopN={setGraphTopN}
                    includeGraphDocs={includeGraphDocs}
                    setIncludeGraphDocs={setIncludeGraphDocs}
                    onResetFilters={handleResetFilters}
                    onOpenPolicyById={openPolicyById}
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
                    isGenerating={isGenerating}
                  />
                </Suspense>
              )}
            </div>
          </main>

          {isMobile && (
            <BottomMobileNav activeView={activeView} setActiveView={navigateView} />
          )}

          {/* 맨 위로 이동 플로팅 버튼 */}
          <AppTooltip content="맨 위로 이동" side="left">
            <button
              type="button"
              onClick={scrollToTop}
              aria-label="맨 위로 이동"
              className={cn(
                'scroll-top-btn fixed right-4 bottom-20 md:right-6 md:bottom-6 z-[90]',
                'flex h-10 w-10 items-center justify-center rounded-full',
                'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-sm)]',
                'transition-all duration-200 hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-white',
                showScrollTop
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 translate-y-2 pointer-events-none'
              )}
            >
              <ArrowUp size={16} />
            </button>
          </AppTooltip>

          {/* 글로벌 ⌘K 커맨드 팔레트 (온디맨드 지연 로드) */}
          {isCommandOpen && (
            <Suspense fallback={null}>
              <CommandPalette
                open={isCommandOpen}
                onOpenChange={setIsCommandOpen}
                documents={documents}
                theme={theme}
                onToggleTheme={toggleTheme}
                onNavigateView={navigateView}
                onSelectCategory={(cat) => {
                  setOnlyBookmarked(false);
                  setSelectedCategory(cat);
                  navigateView('feed');
                }}
                onApplySearch={(q) => {
                  setOnlyBookmarked(false);
                  setSearchQuery(q);
                  navigateView('feed');
                }}
                onOpenPolicy={(doc) => setSelectedPolicy(doc)}
                onOpenCollect={() => setIsCollectModalOpen(true)}
                onResetFilters={handleResetFilters}
                onToggleBookmarks={() => {
                  setOnlyBookmarked(true);
                  navigateView('feed');
                }}
              />
            </Suspense>
          )}

          {/* 에디토리얼 정책 상세 읽기 시트 */}
          <PolicyDetailModal
            policy={selectedPolicy}
            onClose={() => setSelectedPolicy(null)}
            isBookmarked={
              selectedPolicy ? bookmarks.some((b) => b.id === selectedPolicy.id) : false
            }
            onToggleBookmark={toggleBookmark}
            onNotify={showStatus}
          />

          {/* 자료 수집 제어 센터 (온디맨드 지연 로드) */}
          {isCollectModalOpen && (
            <Suspense fallback={null}>
              <CollectModal
                isOpen={isCollectModalOpen}
                onClose={() => setIsCollectModalOpen(false)}
                config={collectConfig}
                onSaveConfig={saveCollectConfig}
                onCollectNow={triggerCollection}
                isCollecting={isCollecting}
                liveProgress={liveProgress}
                stats={stats}
              />
            </Suspense>
          )}

          {/* 저장한 자료 전체 비우기 확인 AlertDialog (window.confirm 대체) */}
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
            offset={isMobile ? 74 : 24}
            toastOptions={{
              style: {
                fontFamily: 'var(--font-sans)',
                borderRadius: '12px',
              },
            }}
          />
      </div>
    </TooltipProvider>
  );
}
