import React from 'react';
import { 
  Megaphone, 
  FileText, 
  Calendar, 
  Copy, 
  Check, 
  Download, 
  RefreshCw, 
  Inbox, 
  RotateCcw,
  Printer 
} from 'lucide-react';

import TodayKeyBriefing from '../feed/TodayKeyBriefing';
import FilterToolbar from '../feed/FilterToolbar';
import PolicyCard from '../feed/PolicyCard';
import RegionalPulsePanel from '../panels/RegionalPulsePanel';
import ScrapBookmarksPanel from '../panels/ScrapBookmarksPanel';
import MarkdownViewer from '../panels/MarkdownViewer';

export default function MobileView({
  activeView,
  setActiveView,
  // 피드 데이터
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
  onResetFilters,
  onOpenMobileFilter,
  onExportCSV,
  // 리포트 관련
  selectedReport,
  triggerGenerateReport,
  isGenerating,
  handleCopyMobileReport,
  handleDownloadMobileReport,
  copiedReport,
  // 통계 관련
  stats,
  clearAllBookmarks,
  removeBookmark,
  onReanalyzePolicy
}) {
  return (
    <div className="mobile-view-container">
      {/* ====================================================================
          1. 브리핑 탭 (briefing)
         ==================================================================== */}
      {activeView === 'briefing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Megaphone size={18} color="var(--save-primary-blue)" />
              <h2 style={{ fontSize: '16.5px', fontWeight: 800 }}>당일 주요 정책 브리핑</h2>
            </div>
            <span className="briefing-count-badge" style={{ backgroundColor: 'var(--save-primary-blue-soft)', color: 'var(--save-primary-blue)' }}>
              {topBriefings.length}건
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {topBriefings.map((doc) => (
              <PolicyCard
                key={doc.id}
                doc={doc}
                isBookmarked={bookmarks.some(b => b.id === doc.id)}
                onToggleBookmark={toggleBookmark}
                onOpenDetail={onOpenDetail}
                onSearchKeyword={(kw) => {
                  setSearchQuery(kw);
                  setActiveView('feed');
                  scrollToTop();
                }}
                onReanalyzePolicy={onReanalyzePolicy}
              />
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
          2. 동향 보고서 탭 (reports)
         ==================================================================== */}
      {activeView === 'reports' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={18} color="var(--save-primary-blue)" />
              <h2 style={{ fontSize: '16.5px', fontWeight: 800 }}>정책 동향 종합 분석 보고서</h2>
            </div>
            <button 
              className="btn-gnb-action report"
              onClick={triggerGenerateReport}
              disabled={isGenerating}
              style={{ height: '30px', fontSize: '11.5px', padding: '0 10px' }}
            >
              <FileText size={12} />
              <span>{isGenerating ? '작성 중' : '신규 생성'}</span>
            </button>
          </div>

          {selectedReport ? (
            <div className="sidebar-widget-card" style={{ padding: '16px' }}>
              {/* 인쇄 전용 공문서 머리말 */}
              <div className="print-official-header" style={{ display: 'none' }}>
                <div className="gov-title">교육정책 분석평가 지원시스템 (K-EPASS)</div>
                <div className="gov-sub">
                  문서 구분: 정책 현안 및 동향 종합 분석 보고서 | 작성일자: {selectedReport.report_date} | 발행처: K-EPASS 정책분석센터
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <span style={{ fontSize: '12px', color: 'var(--save-text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Calendar size={12} />
                  {selectedReport.report_date}
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button className="btn-report-util" onClick={() => window.print()} title="A4 인쇄 / PDF 저장">
                    <Printer size={12} />
                    <span>인쇄</span>
                  </button>
                  <button className="btn-report-util" onClick={handleCopyMobileReport}>
                    {copiedReport ? <Check size={12} color="var(--save-semantic-green)" /> : <Copy size={12} />}
                    <span>{copiedReport ? '복사 완료' : '복사'}</span>
                  </button>
                  <button className="btn-report-util" onClick={handleDownloadMobileReport}>
                    <Download size={12} />
                    <span>.md</span>
                  </button>
                </div>
              </div>

              <h3 style={{ fontSize: '16px', fontWeight: 800, lineHeight: 1.4, marginBottom: '12px', color: 'var(--save-text-primary)' }}>
                {selectedReport.title}
              </h3>

              <div style={{ marginTop: '10px' }}>
                <MarkdownViewer content={selectedReport.content} />
              </div>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--save-text-muted)', backgroundColor: 'var(--save-bg-card)', borderRadius: '12px', border: '1px solid var(--save-border)' }}>
              <FileText size={36} color="var(--save-primary-blue)" style={{ margin: '0 auto 10px', opacity: 0.7 }} />
              <p style={{ fontSize: '13.5px' }}>작성된 종합 분석 보고서가 없습니다.</p>
              <button 
                className="theme-chip active" 
                style={{ marginTop: '12px' }} 
                onClick={triggerGenerateReport}
                disabled={isGenerating}
              >
                {isGenerating ? '보고서 작성 중...' : '동향 보고서 생성하기'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          3. 시도현황 탭 (radar)
         ==================================================================== */}
      {activeView === 'radar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <h2 style={{ fontSize: '16.5px', fontWeight: 800 }}>전국 16개 시도 교육청 현황</h2>
            <span style={{ fontSize: '11.5px', color: 'var(--save-text-muted)' }}>터치 시 해당 지역 필터링</span>
          </div>
          <div className="sidebar-widget-card" style={{ padding: '14px' }}>
            <RegionalPulsePanel
              stats={stats}
              onSelectRegion={(reg) => {
                setSelectedRegion(reg);
                setActiveView('feed');
                scrollToTop();
              }}
              currentRegion={selectedRegion}
            />
          </div>
        </div>
      )}

      {/* ====================================================================
          4. 스크랩 탭 (scraps)
         ==================================================================== */}
      {activeView === 'scraps' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
            <h2 style={{ fontSize: '16.5px', fontWeight: 800 }}>보관된 관심 정책 ({bookmarks.length}건)</h2>
            {bookmarks.length > 0 && (
              <button 
                onClick={clearAllBookmarks}
                style={{ background: 'transparent', border: 'none', color: 'var(--save-semantic-red)', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
              >
                전체 비우기
              </button>
            )}
          </div>
          <div className="sidebar-widget-card" style={{ padding: '14px' }}>
            <ScrapBookmarksPanel
              bookmarks={bookmarks}
              onOpenDetail={onOpenDetail}
              onRemoveBookmark={removeBookmark}
              onClearAll={clearAllBookmarks}
            />
          </div>
        </div>
      )}

      {/* ====================================================================
          5. 실시간 피드 탭 (feed - 기본 화면)
         ==================================================================== */}
      {activeView === 'feed' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* 오늘의 속보 요약 카드 */}
          <TodayKeyBriefing
            topPolicies={topBriefings.length > 0 ? topBriefings : documents.slice(0, 4)}
            onSelectPolicy={onOpenDetail}
          />

          {/* 1줄 가로 테마 칩 & [상세 필터 ⚙️] 버튼 */}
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
            onOpenMobileFilter={onOpenMobileFilter}
            onExportCSV={onExportCSV}
          />

          {/* 피드 리스트 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {loadingDocs ? (
              <div style={{ textAlign: 'center', padding: '50px 16px', color: 'var(--save-text-muted)' }}>
                <RefreshCw size={26} className="icon-spin" style={{ margin: '0 auto 10px' }} />
                <p style={{ fontSize: '13.5px', fontWeight: 500 }}>
                  교육정책 보도자료 데이터를 동기화하는 중입니다...
                </p>
              </div>
            ) : displayDocuments.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '50px 16px', color: 'var(--save-text-muted)', backgroundColor: 'var(--save-bg-card)', borderRadius: '12px', border: '1px solid var(--save-border)' }}>
                <Inbox size={38} style={{ margin: '0 auto 10px', opacity: 0.6 }} />
                <p style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--save-text-primary)' }}>
                  일치하는 교육정책 문서가 없습니다.
                </p>
                <button
                  className="theme-chip active"
                  style={{ marginTop: '14px', display: 'inline-flex' }}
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
      )}
    </div>
  );
}
