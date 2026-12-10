import React from 'react';
import { RefreshCw, SlidersHorizontal, Download, Calendar } from 'lucide-react';

export default function FilterToolbar({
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
  docCount,
  onRefresh,
  loading,
  onOpenMobileFilter,
  onExportCSV
}) {
  const isFilterActive = selectedRegion !== '전체' || selectedSchoolLevel !== '전체' || Boolean(selectedDaysAgo);

  return (
    <div className="filter-toolbar">
      {/* 1. 1줄 테마 가로 스크롤 칩 (PC & 모바일 공통) */}
      <div className="theme-chips-row">
        {categories.map((cat) => (
          <button
            key={cat}
            className={`theme-chip ${selectedCategory === cat ? 'active' : ''}`}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* 2. 하단 필터 툴바 */}
      <div className="dropdowns-row">
        {/* 모바일 화면: 간결한 [필터 ⚙️] 원터치 버튼 */}
        <div className="mobile-filter-trigger-wrap">
          <button 
            className={`btn-mobile-filter-trigger ${isFilterActive ? 'active' : ''}`}
            onClick={onOpenMobileFilter}
            type="button"
          >
            <SlidersHorizontal size={13} />
            <span>상세 필터 {isFilterActive ? '(적용중)' : ''}</span>
          </button>
        </div>

        {/* PC 화면: 콤팩트 셀렉트 드롭다운 */}
        <div className="dropdown-selectors-group pc-only-selectors">
          {/* 출처/지역 셀렉트 */}
          <select
            className="filter-select"
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
            title="기관 및 지역 선택"
          >
            <option value="전체">모든 지역 · 출처</option>
            <optgroup label="중앙 및 수도권">
              <option value="전국/중앙">대한민국 교육부</option>
              <option value="서울">서울시교육청</option>
              <option value="경기">경기도교육청</option>
              <option value="인천">인천시교육청</option>
            </optgroup>
            <optgroup label="영남권">
              <option value="부산">부산시교육청</option>
              <option value="대구">대구시교육청</option>
              <option value="울산">울산시교육청</option>
              <option value="경북">경북교육청</option>
              <option value="경남">경남교육청</option>
            </optgroup>
            <optgroup label="충청 · 강원 · 호남 · 제주">
              <option value="대전">대전시교육청</option>
              <option value="세종">세종시교육청</option>
              <option value="충북">충북교육청</option>
              <option value="충남">충남교육청</option>
              <option value="강원">강원도교육청</option>
              <option value="전북">전북교육청</option>
              <option value="광주·전남">광주·전남교육청</option>
              <option value="제주">제주도교육청</option>
            </optgroup>
            <optgroup label="해외 교육선진국 & OECD">
              <option value="해외">해외 전체 (11개국)</option>
              <option value="해외/미국">미국 교육부 (DoE)</option>
              <option value="해외/영국">영국 교육부 (DfE)</option>
              <option value="해외/호주">호주 교육부</option>
              <option value="해외/싱가포르">싱가포르 MOE</option>
              <option value="해외/일본">일본 문부과학성 (MEXT)</option>
              <option value="해외/핀란드">핀란드 교육부</option>
              <option value="국제기구">OECD / UNESCO</option>
            </optgroup>
          </select>

          {/* 학교급 셀렉트 */}
          <select
            className="filter-select"
            value={selectedSchoolLevel}
            onChange={(e) => setSelectedSchoolLevel(e.target.value)}
            title="학교급 선택"
          >
            {schoolLevels.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl === '전체' ? '모든 학교급' : lvl}
              </option>
            ))}
          </select>

          {/* 수집 기간 셀렉트 */}
          <select
            className="filter-select"
            value={selectedDaysAgo || ''}
            onChange={(e) => setSelectedDaysAgo(e.target.value ? Number(e.target.value) : null)}
            title="수집 기간 선택"
          >
            <option value="">전체 기간</option>
            <option value="7">최근 7일</option>
            <option value="30">최근 30일</option>
            <option value="90">최근 90일</option>
            <option value="365">최근 1년</option>
          </select>

          {/* 정렬 셀렉트 */}
          <select
            className="filter-select"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            title="정렬 기준"
          >
            <option value="latest">최신순</option>
            <option value="importance">중요도순 (상위)</option>
            <option value="oldest">오래된순</option>
          </select>
        </div>

        {/* 우측 건수, CSV 내보내기, 새로고침 */}
        <div className="toolbar-stats-group">
          <span className="doc-count-tag">
            총 <strong>{docCount}</strong>건
          </span>

          {onExportCSV && (
            <button
              type="button"
              className="btn-report-util"
              onClick={onExportCSV}
              title="현재 목록을 CSV 파일로 다운로드"
              style={{ height: '30px', padding: '0 8px', fontSize: '11.5px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <Download size={12} />
              <span>CSV</span>
            </button>
          )}

          <button
            className="btn-refresh-feed"
            onClick={onRefresh}
            title="피드 새로고침"
            aria-label="피드 새로고침"
          >
            <RefreshCw size={13} className={loading ? 'icon-spin' : ''} />
          </button>
        </div>
      </div>
    </div>
  );
}
