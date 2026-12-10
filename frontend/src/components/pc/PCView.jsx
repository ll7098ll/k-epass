import React from 'react';
import { RefreshCw, Inbox, Bookmark, RotateCcw } from 'lucide-react';

import TodayKeyBriefing from '../feed/TodayKeyBriefing';
import FilterToolbar from '../feed/FilterToolbar';
import PolicyCard from '../feed/PolicyCard';
import SidebarWidgets from '../panels/SidebarWidgets';

export default function PCView({
  // 피드 데이터 및 상태
  topBriefings,
  documents,
  displayDocuments,
  loadingDocs,
  bookmarks,
  toggleBookmark,
  onOpenDetail,
  setSearchQuery,
  scrollToTop,
  // 필터 관련
  categories,
  selectedCategory,
  setSelectedCategory,
  selectedRegion,
  setSelectedRegion,
  schoolLevels,
  selectedSchoolLevel,
  setSelectedSchoolLevel,
  selectedDaysAgo,
  setSelectedDaysAgo,
  sortOrder,
  setSortOrder,
  fetchDocuments,
  activeView,
  setActiveView,
  onResetFilters,
  onExportCSV,
  // 위젯 관련
  selectedReport,
  triggerGenerateReport,
  isGenerating,
  setIsReportModalOpen,
  stats,
  onReanalyzePolicy
}) {
  return (
    <div className="dashboard-grid">
      {/* 1. 좌측: 메인 스트림 피드 컬럼 (약 68%) */}
      <div className="main-stream-column">
        {/* A. 당일 주요 정책 브리핑 배너 */}
        <TodayKeyBriefing
          topPolicies={topBriefings.length > 0 ? topBriefings : documents.slice(0, 4)}
          onSelectPolicy={onOpenDetail}
        />

        {/* B. 1줄 가로 테마 칩 & PC 콤팩트 필터 툴바 */}
        <FilterToolbar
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
          docCount={displayDocuments.length}
          onRefresh={fetchDocuments}
          loading={loadingDocs}
          onOpenMobileFilter={() => {}}
          onExportCSV={onExportCSV}
        />

        {/* 주요 정책 보관함 모아보기 활성화 배너 */}
        {activeView === 'scraps' && (
          <div style={{ padding: '12px 18px', backgroundColor: 'var(--save-primary-blue-soft)', borderRadius: '10px', border: '1px solid rgba(29, 78, 216, 0.25)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 600, color: 'var(--save-primary-blue)' }}>
              <Bookmark size={16} fill="currentColor" />
              <span>보관된 주요 정책 ({bookmarks.length}건) 목록입니다.</span>
            </div>
            <button 
              className="widget-card-action"
              onClick={() => setActiveView('feed')}
            >
              전체 정책 목록 보기
            </button>
          </div>
        )}

        {/* C. 고밀도 정책 카드 리스트 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {loadingDocs ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--save-text-muted)' }}>
              <RefreshCw size={28} className="icon-spin" style={{ margin: '0 auto 12px' }} />
              <p style={{ fontSize: '14px', fontWeight: 500 }}>
                교육정책 보도자료 데이터를 동기화하는 중입니다...
              </p>
            </div>
          ) : displayDocuments.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '70px 20px', color: 'var(--save-text-muted)', backgroundColor: 'var(--save-bg-card)', borderRadius: '12px', border: '1px solid var(--save-border)' }}>
              <Inbox size={42} style={{ margin: '0 auto 12px', opacity: 0.6 }} />
              <p style={{ fontSize: '15px', fontWeight: 600, color: 'var(--save-text-primary)' }}>
                {activeView === 'scraps' ? '보관함에 저장된 정책이 없습니다.' : '일치하는 교육정책 문서가 없습니다.'}
              </p>
              <p style={{ fontSize: '13px', marginTop: '6px' }}>
                {activeView === 'scraps' ? '관심 있는 정책 카드의 보관(★) 버튼을 눌러 저장해 보세요.' : '검색어나 필터 조건을 변경해 보시기 바랍니다.'}
              </p>
              <button
                className="theme-chip active"
                style={{ marginTop: '16px', display: 'inline-flex' }}
                onClick={onResetFilters}
              >
                <RotateCcw size={12} style={{ marginRight: '5px' }} />
                필터 전체 초기화
              </button>
            </div>
          ) : (
            displayDocuments.map((doc) => {
              const isBookmarked = bookmarks.some(b => b.id === doc.id);
              return (
                <PolicyCard
                  key={doc.id}
                  doc={doc}
                  isBookmarked={isBookmarked}
                  onToggleBookmark={toggleBookmark}
                  onOpenDetail={onOpenDetail}
                  onSearchKeyword={(kw) => {
                    setSearchQuery(kw);
                    scrollToTop();
                  }}
                  onReanalyzePolicy={onReanalyzePolicy}
                />
              );
            })
          )}
        </div>
      </div>

      {/* 2. 우측: PC 상시 인텔리전스 위젯 컬럼 (약 32% Sticky) */}
      <SidebarWidgets
        selectedReport={selectedReport}
        onGenerateReport={triggerGenerateReport}
        isGenerating={isGenerating}
        onOpenReportModal={() => setIsReportModalOpen(true)}
        documents={documents}
        onSelectKeyword={(kw) => {
          setSearchQuery(kw);
          scrollToTop();
        }}
        stats={stats}
        onSelectRegion={(reg) => {
          setSelectedRegion(reg);
          scrollToTop();
        }}
        currentRegion={selectedRegion}
        bookmarks={bookmarks}
        onOpenScrapsView={() => {
          setActiveView('scraps');
          scrollToTop();
        }}
      />
    </div>
  );
}
