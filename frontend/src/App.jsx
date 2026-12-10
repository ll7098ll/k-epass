import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ArrowUp, CheckCircle2, AlertCircle } from 'lucide-react';

// 1. PC 전용 컴포넌트
import PCHeader from './components/pc/PCHeader';
import PCView from './components/pc/PCView';

// 2. 모바일 전용 컴포넌트
import MobileHeader from './components/mobile/MobileHeader';
import MobileView from './components/mobile/MobileView';
import BottomMobileNav from './components/layout/BottomMobileNav';
import MobileFilterSheet from './components/feed/MobileFilterSheet';

// 3. 공통 모달
import PolicyDetailModal from './components/feed/PolicyDetailModal';
import AIReportModal from './components/panels/AIReportModal';
import EngineSettingsPage from './components/settings/EngineSettingsPage';
import { API_BASE } from './api/client';

export default function App() {
  // 1. 테마 상태 (기본값: 라이트 모드)
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('eduradar_theme') || 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('eduradar_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  };

  // 2. Gemini API 키 및 기본 모델 상태 (localStorage 연동)
  const [geminiApiKey, setGeminiApiKey] = useState(() => {
    return localStorage.getItem('eduradar_gemini_api_key') || '';
  });
  const [geminiModel, setGeminiModel] = useState(() => {
    const saved = localStorage.getItem('eduradar_gemini_model');
    const retired = ['gemini-1.5-flash', 'gemini-2.0-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro'];
    if (!saved || retired.includes(saved)) {
      return 'gemini-3.8-flash';
    }
    return saved;
  });

  // 공통 AI 요청 헤더 헬퍼
  const getAiHeaders = useCallback(() => {
    const headers = {};
    if (geminiApiKey && geminiApiKey.trim()) {
      headers['X-Gemini-Api-Key'] = geminiApiKey.trim();
    }
    if (geminiModel && geminiModel.trim()) {
      headers['X-Gemini-Model'] = geminiModel.trim();
    }
    return headers;
  }, [geminiApiKey, geminiModel]);

  // 3. PC / 모바일 디바이스 감지 (반응형 768px 기준)
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // 4. 현재 활성 뷰 ('feed' | 'briefing' | 'reports' | 'radar' | 'scraps')
  const [activeView, setActiveView] = useState('feed');

  // 5. 모달 및 시트 상태
  const [selectedPolicyForModal, setSelectedPolicyForModal] = useState(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  // 6. 데이터 상태
  const [documents, setDocuments] = useState([]);
  const [reports, setReports] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedReport, setSelectedReport] = useState(null);

  // 7. 북마크(스크랩) 로컬스토리지 연동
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

  const toggleBookmark = (doc) => {
    setBookmarks((prev) => {
      const exists = prev.some(b => b.id === doc.id);
      if (exists) {
        showStatus(`'${doc.title.substring(0, 20)}...' 보관이 해제되었습니다.`, 'info');
        return prev.filter(b => b.id !== doc.id);
      } else {
        showStatus(`'${doc.title.substring(0, 20)}...' 이(가) 주요 정책 보관함에 저장되었습니다.`, 'success');
        return [doc, ...prev];
      }
    });
  };

  const removeBookmark = (docId) => {
    setBookmarks(prev => prev.filter(b => b.id !== docId));
  };

  const clearAllBookmarks = () => {
    if (window.confirm('저장된 주요 정책을 모두 비우시겠습니까?')) {
      setBookmarks([]);
      showStatus('보관함 목록이 비워졌습니다.', 'info');
    }
  };

  // 8. 검색 및 다차원 필터 상태
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('전체');
  const [selectedRegion, setSelectedRegion] = useState('전체');
  const [selectedSchoolLevel, setSelectedSchoolLevel] = useState('전체');
  const [selectedDaysAgo, setSelectedDaysAgo] = useState(null);
  const [sortOrder, setSortOrder] = useState('latest');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const docsAbortRef = useRef(null);

  const categories = ["전체", "초중등교육", "고등교육", "AI/디지털 교육", "교육 복지/늘봄", "교권/안전", "글로벌 교육동향"];
  const schoolLevels = ["전체", "유아/보육", "초등", "중고등", "대학/고등교육", "평생/직업"];

  // 9. 비동기 통신 및 로딩 상태
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [isCollecting, setIsCollecting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusToast, setStatusToast] = useState(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 280);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showStatus = (msg, type = 'info') => {
    setStatusToast({ msg, type });
    setTimeout(() => setStatusToast(null), 3500);
  };

  // 정책 목록 CSV 내보내기 함수
  const exportDocumentsToCSV = useCallback(() => {
    if (!documents || documents.length === 0) {
      showStatus("내보낼 정책 문서 데이터가 없습니다.", "info");
      return;
    }

    const headers = ["일련번호", "발행기관", "관할지역", "분야", "학교급", "중요도", "제목", "발행일자", "원문URL", "소관부서", "핵심요약"];
    const rows = documents.map((doc, idx) => [
      idx + 1,
      `"${(doc.source_name || '').replace(/"/g, '""')}"`,
      `"${(doc.region || '').replace(/"/g, '""')}"`,
      `"${(doc.category || '').replace(/"/g, '""')}"`,
      `"${(doc.school_level || '').replace(/"/g, '""')}"`,
      `"${doc.impact_level === 'HIGH' ? '상(중점)' : doc.impact_level === 'LOW' ? '일반' : '중(보통)'}"`,
      `"${(doc.translated_title || doc.title || '').replace(/"/g, '""')}"`,
      `"${doc.published_at ? new Date(doc.published_at).toISOString().split('T')[0] : ''}"`,
      `"${(doc.url || '').replace(/"/g, '""')}"`,
      `"${(doc.department || '').replace(/"/g, '""')}"`,
      `"${(doc.summary_3lines || '').replace(/\n/g, ' / ').replace(/"/g, '""')}"`
    ]);

    const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `K-EPASS_교육정책_목록_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showStatus("정책 목록이 CSV(엑셀 호환) 파일로 다운로드되었습니다.", "success");
  }, [documents]);

  // API 통신 함수들
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/stats`);
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error("통계 조회 실패", err);
    }
  }, []);

  const fetchDocuments = useCallback(async () => {
    if (docsAbortRef.current) {
      docsAbortRef.current.abort();
    }
    const controller = new AbortController();
    docsAbortRef.current = controller;

    setLoadingDocs(true);
    try {
      const params = new URLSearchParams();
      if (selectedCategory && selectedCategory !== "전체") params.append("category", selectedCategory);
      if (selectedRegion && selectedRegion !== "전체") params.append("region", selectedRegion);
      if (selectedSchoolLevel && selectedSchoolLevel !== "전체") params.append("school_level", selectedSchoolLevel);
      if (selectedDaysAgo) params.append("days_ago", selectedDaysAgo);
      if (sortOrder) params.append("sort_by", sortOrder);
      if (debouncedSearchQuery.trim()) params.append("search", debouncedSearchQuery.trim());

      const res = await fetch(`${API_BASE}/api/documents?${params.toString()}`, {
        signal: controller.signal
      });
      if (res.ok) {
        const data = await res.json();
        setDocuments(data);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error("문서 목록 조회 실패", err);
      showStatus("정책 보도자료 목록을 불러오지 못했습니다.", "error");
    } finally {
      if (docsAbortRef.current === controller) {
        setLoadingDocs(false);
      }
    }
  }, [selectedCategory, selectedRegion, selectedSchoolLevel, selectedDaysAgo, sortOrder, debouncedSearchQuery]);

  const fetchReports = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/reports`);
      if (res.ok) {
        const data = await res.json();
        setReports(data);
        if (data.length > 0) {
          setSelectedReport(prev => prev || data[0]);
        }
      }
    } catch (err) {
      console.error("리포트 목록 조회 실패", err);
    }
  }, []);

  useEffect(() => {
    fetchStats();
    fetchReports();
  }, [fetchStats, fetchReports]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // 데이터 동기화 수집 트리거 (중복 실행 방지 + /api/collect/status 완료 폴링)
  const triggerCollection = async () => {
    if (isCollecting) return;
    setIsCollecting(true);
    showStatus(`교육부 및 16개 시도교육청, 해외 공식 채널로부터 최신 정책 데이터를 동기화하는 중입니다...`, "info");
    try {
      const res = await fetch(`${API_BASE}/api/collect?mock=false`, { 
        method: "POST",
        headers: getAiHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (data.started === false) {
        showStatus(data.message || "이미 수집이 진행 중입니다.", "info");
      }

      const pollStatus = async () => {
        try {
          const stRes = await fetch(`${API_BASE}/api/collect/status`);
          if (!stRes.ok) {
            setIsCollecting(false);
            return;
          }
          const st = await stRes.json();
          if (st.running) {
            setTimeout(pollStatus, 3000);
          } else {
            await Promise.all([fetchDocuments(), fetchStats()]);
            setIsCollecting(false);
            if (st.last_error) {
              showStatus(`동기화 중 오류가 발생했습니다: ${st.last_error}`, "error");
            } else {
              const failCnt = Array.isArray(st.failed_sources) ? st.failed_sources.length : 0;
              const failNote = failCnt > 0 ? ` · 미수집 ${failCnt}개 기관` : '';
              showStatus(`정책 데이터 동기화 완료 (신규 ${st.added_count ?? 0}건 수집${failNote})`, "success");
            }
          }
        } catch {
          setIsCollecting(false);
        }
      };

      setTimeout(pollStatus, 3000);
    } catch {
      showStatus("데이터 동기화 요청 전달에 실패했습니다.", "error");
      setIsCollecting(false);
    }
  };

  // 정책 동향 종합 보고서 생성 트리거 (테마 및 개인 API 키 반영)
  const triggerGenerateReport = async (theme = "전체 종합") => {
    setIsGenerating(true);
    const themeName = typeof theme === 'string' ? theme : "전체 종합";
    showStatus(`'${themeName}' 현안을 종합하여 공문서 표준 정책 동향 분석 보고서를 작성 중입니다...`, "info");
    try {
      const res = await fetch(`${API_BASE}/api/reports/generate?theme=${encodeURIComponent(themeName)}`, { 
        method: "POST",
        headers: getAiHeaders()
      });
      if (res.ok) {
        const newReport = await res.json();
        setSelectedReport(newReport);
        await fetchReports();
        if (!isMobile) {
          setIsReportModalOpen(true);
        } else {
          setActiveView('reports');
        }
        showStatus(`[${themeName}] 정책 동향 종합 분석 보고서가 생성되었습니다.`, "success");
      }
    } catch {
      showStatus("보고서 생성에 실패했습니다.", "error");
    } finally {
      setIsGenerating(false);
    }
  };

  // 개별 문서 정책 요약 재분석 트리거
  const reanalyzeDocument = async (docId) => {
    showStatus(`해당 정책 문서에 대해 요약 재분석을 실행합니다...`, "info");
    try {
      const res = await fetch(`${API_BASE}/api/documents/${docId}/re-analyze`, {
        method: "POST",
        headers: getAiHeaders()
      });
      if (res.ok) {
        const updatedDoc = await res.json();
        setDocuments(prev => prev.map(d => d.id === docId ? updatedDoc : d));
        setBookmarks(prev => prev.map(d => d.id === docId ? updatedDoc : d));
        if (selectedPolicyForModal && selectedPolicyForModal.id === docId) {
          setSelectedPolicyForModal(updatedDoc);
        }
        showStatus("정책 요약 및 중요도 재분석이 완료되었습니다.", "success");
      } else {
        showStatus("재분석 요청에 실패했습니다.", "error");
      }
    } catch {
      showStatus("재분석 통신 중 오류가 발생했습니다.", "error");
    }
  };

  // 필터 초기화
  const handleResetFilters = () => {
    setActiveView('feed');
    setSelectedCategory('전체');
    setSelectedRegion('전체');
    setSelectedSchoolLevel('전체');
    setSearchQuery('');
    scrollToTop();
  };

  // 정렬 처리
  // 정렬은 서버 측에서 sort_by 파라미터로 처리됨
  const sortedDocuments = documents;

  // 상단 속보 아이템
  const topBriefings = documents
    .filter(d => (d.source_name || '').includes('교육부') || (d.summary_3lines && d.summary_3lines.length > 30))
    .slice(0, 4);

  // 스크랩 뷰 선택 시 표시할 문서 목록
  const displayDocuments = activeView === 'scraps' && !isMobile ? bookmarks : sortedDocuments;

  // 모바일 리포트 복사/다운로드
  const handleCopyMobileReport = () => {
    if (!selectedReport) return;
    navigator.clipboard.writeText(selectedReport.content);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const handleDownloadMobileReport = () => {
    if (!selectedReport) return;
    const blob = new Blob([selectedReport.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedReport.title}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="app-shell">
      {/* 1. 기기별 전용 헤더 렌더링 (PC vs 모바일 완전 분리) */}
      {isMobile ? (
        <MobileHeader
          onLogoClick={handleResetFilters}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onCollect={triggerCollection}
          isCollecting={isCollecting}
          theme={theme}
          toggleTheme={toggleTheme}
          onOpenApiKeyModal={() => setActiveView(prev => prev === 'settings' ? 'feed' : 'settings')}
          hasApiKey={Boolean(geminiApiKey && geminiApiKey.trim())}
          activeView={activeView}
        />
      ) : (
        <PCHeader
          onLogoClick={handleResetFilters}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onCollect={triggerCollection}
          isCollecting={isCollecting}
          onGenerateReport={() => triggerGenerateReport("전체 종합")}
          isGenerating={isGenerating}
          theme={theme}
          toggleTheme={toggleTheme}
          totalChannels={stats ? (stats.korean_count > 0 ? 28 : 16) : 28}
          onOpenApiKeyModal={() => setActiveView(prev => prev === 'settings' ? 'feed' : 'settings')}
          hasApiKey={Boolean(geminiApiKey && geminiApiKey.trim())}
          currentModel={geminiModel}
          activeView={activeView}
        />
      )}

      {/* 2. 기기별 전용 본문 뷰 렌더링 (PC vs 모바일 완전 분리) */}
      <div className="app-body" style={{ marginTop: isMobile ? '52px' : '62px' }}>
        <div className="dashboard-container" style={{ padding: isMobile ? '12px 14px 84px 14px' : '24px 20px 80px 20px' }}>
          {activeView === 'settings' ? (
            /* 분석 엔진 관리 센터 전용 페이지 */
            <EngineSettingsPage
              apiKey={geminiApiKey}
              setApiKey={setGeminiApiKey}
              model={geminiModel}
              setModel={setGeminiModel}
              onBack={() => setActiveView('feed')}
              onSaveSuccess={(msg) => showStatus(msg, 'success')}
              bookmarksCount={bookmarks.length}
              onClearAllBookmarks={clearAllBookmarks}
            />
          ) : isMobile ? (
            /* 모바일 전용 5대 독립 화면 렌더러 */
            <MobileView
              activeView={activeView}
              setActiveView={setActiveView}
              topBriefings={topBriefings}
              documents={documents}
              displayDocuments={displayDocuments}
              loadingDocs={loadingDocs}
              bookmarks={bookmarks}
              toggleBookmark={toggleBookmark}
              onOpenDetail={(doc) => setSelectedPolicyForModal(doc)}
              setSearchQuery={setSearchQuery}
              scrollToTop={scrollToTop}
              categories={categories}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              selectedRegion={selectedRegion}
              setSelectedRegion={setSelectedRegion}
              schoolLevels={schoolLevels}
              selectedSchoolLevel={selectedSchoolLevel}
              setSelectedSchoolLevel={setSelectedSchoolLevel}
              selectedDaysAgo={selectedDaysAgo}
              setSelectedDaysAgo={setSelectedDaysAgo}
              sortOrder={sortOrder}
              setSortOrder={setSortOrder}
              fetchDocuments={fetchDocuments}
              onResetFilters={handleResetFilters}
              onOpenMobileFilter={() => setIsMobileFilterOpen(true)}
              onExportCSV={exportDocumentsToCSV}
              selectedReport={selectedReport}
              triggerGenerateReport={triggerGenerateReport}
              isGenerating={isGenerating}
              handleCopyMobileReport={handleCopyMobileReport}
              handleDownloadMobileReport={handleDownloadMobileReport}
              copiedReport={copiedReport}
              stats={stats}
              clearAllBookmarks={clearAllBookmarks}
              removeBookmark={removeBookmark}
              onReanalyzePolicy={reanalyzeDocument}
            />
          ) : (
            /* PC 전용 2열 대시보드 (본문 68% : 위젯 32%) */
            <PCView
              topBriefings={topBriefings}
              documents={documents}
              displayDocuments={displayDocuments}
              loadingDocs={loadingDocs}
              bookmarks={bookmarks}
              toggleBookmark={toggleBookmark}
              onOpenDetail={(doc) => setSelectedPolicyForModal(doc)}
              setSearchQuery={setSearchQuery}
              scrollToTop={scrollToTop}
              categories={categories}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              selectedRegion={selectedRegion}
              setSelectedRegion={setSelectedRegion}
              schoolLevels={schoolLevels}
              selectedSchoolLevel={selectedSchoolLevel}
              setSelectedSchoolLevel={setSelectedSchoolLevel}
              selectedDaysAgo={selectedDaysAgo}
              setSelectedDaysAgo={setSelectedDaysAgo}
              sortOrder={sortOrder}
              setSortOrder={setSortOrder}
              fetchDocuments={fetchDocuments}
              activeView={activeView}
              setActiveView={setActiveView}
              onResetFilters={handleResetFilters}
              onExportCSV={exportDocumentsToCSV}
              selectedReport={selectedReport}
              triggerGenerateReport={triggerGenerateReport}
              isGenerating={isGenerating}
              setIsReportModalOpen={setIsReportModalOpen}
              stats={stats}
              onReanalyzePolicy={reanalyzeDocument}
            />
          )}
        </div>
      </div>

      {/* 3. 모바일 전용 5탭 하단 내비게이션 바 */}
      {isMobile && (
        <BottomMobileNav
          activeView={activeView}
          setActiveView={(view) => {
            setActiveView(view);
            scrollToTop();
          }}
          scrapCount={bookmarks.length}
        />
      )}

      {/* 4. 플로팅 맨 위로 스크롤 버튼 */}
      <button
        className={`scroll-top-btn ${showScrollTop ? 'visible' : ''}`}
        onClick={scrollToTop}
        title="맨 위로 이동"
        aria-label="맨 위로 스크롤"
        style={{ bottom: isMobile ? '70px' : '28px', right: isMobile ? '16px' : '28px' }}
      >
        <ArrowUp size={18} />
      </button>

      {/* 5. 모바일 전용 상세 필터 슬라이드업 바텀시트 */}
      {isMobile && (
        <MobileFilterSheet
          isOpen={isMobileFilterOpen}
          onClose={() => setIsMobileFilterOpen(false)}
          selectedRegion={selectedRegion}
          setSelectedRegion={setSelectedRegion}
          schoolLevels={schoolLevels}
          selectedSchoolLevel={selectedSchoolLevel}
          setSelectedSchoolLevel={setSelectedSchoolLevel}
          selectedDaysAgo={selectedDaysAgo}
          setSelectedDaysAgo={setSelectedDaysAgo}
          sortOrder={sortOrder}
          setSortOrder={setSortOrder}
          onReset={handleResetFilters}
        />
      )}

      {/* 6. 정책 원문 전문 열람 모달 (공통) */}
      <PolicyDetailModal
        policy={selectedPolicyForModal}
        onClose={() => setSelectedPolicyForModal(null)}
        isBookmarked={selectedPolicyForModal ? bookmarks.some(b => b.id === selectedPolicyForModal.id) : false}
        onToggleBookmark={toggleBookmark}
      />

      {/* 7. AI 정책 리포트 전문 모달 (PC 전용) */}
      {!isMobile && (
        <AIReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          reports={reports}
          selectedReport={selectedReport}
          setSelectedReport={setSelectedReport}
        />
      )}

      {/* 8. 상태 토스트 알림 */}
      {statusToast && (
        <div className={`status-toast ${statusToast.type}`}>
          {statusToast.type === 'success' ? (
            <CheckCircle2 size={16} />
          ) : (
            <AlertCircle size={16} />
          )}
          <span>{statusToast.msg}</span>
        </div>
      )}
    </div>
  );
}
