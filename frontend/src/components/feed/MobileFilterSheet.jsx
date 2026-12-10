import React from 'react';
import { X, Check, RotateCcw } from 'lucide-react';

export default function MobileFilterSheet({
  isOpen,
  onClose,
  selectedRegion,
  setSelectedRegion,
  schoolLevels,
  selectedSchoolLevel,
  setSelectedSchoolLevel,
  selectedDaysAgo,
  setSelectedDaysAgo,
  sortOrder,
  setSortOrder,
  onReset
}) {
  if (!isOpen) return null;

  const regionsList = [
    { label: '모든 지역', value: '전체' },
    { label: '대한민국 교육부', value: '전국/중앙' },
    { label: '서울시교육청', value: '서울' },
    { label: '경기도교육청', value: '경기' },
    { label: '인천시교육청', value: '인천' },
    { label: '부산시교육청', value: '부산' },
    { label: '대구시교육청', value: '대구' },
    { label: '대전시교육청', value: '대전' },
    { label: '세종시교육청', value: '세종' },
    { label: '강원도교육청', value: '강원' },
    { label: '충청 (충북·충남)', value: '충' },
    { label: '호남 (전북·광주·전남)', value: '전' },
    { label: '영남 (울산·경북·경남)', value: '경' },
    { label: '제주도교육청', value: '제주' },
    { label: '해외 교육당국 & OECD', value: '해외' }
  ];

  const daysList = [
    { label: '전체 기간', value: null },
    { label: '최근 7일', value: 7 },
    { label: '최근 30일', value: 30 },
    { label: '최근 90일', value: 90 },
    { label: '최근 1년', value: 365 },
  ];

  return (
    <div className="mobile-sheet-overlay" onClick={onClose}>
      <div className="mobile-sheet-card" onClick={(e) => e.stopPropagation()}>
        {/* 시트 헤더 */}
        <div className="mobile-sheet-header">
          <span style={{ fontSize: '15px', fontWeight: 800 }}>상세 필터 설정</span>
          <button className="drawer-close-btn" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        {/* 시트 본문 */}
        <div className="mobile-sheet-body">
          {/* 1. 지역/출처 선택 */}
          <div className="mobile-sheet-section">
            <span className="mobile-sheet-label">지역 및 발행기관</span>
            <div className="mobile-sheet-chips">
              {regionsList.map((reg) => (
                <button
                  key={reg.value}
                  className={`mobile-sheet-chip ${selectedRegion === reg.value ? 'active' : ''}`}
                  onClick={() => setSelectedRegion(reg.value)}
                >
                  {reg.label}
                  {selectedRegion === reg.value && <Check size={12} style={{ marginLeft: '3px' }} />}
                </button>
              ))}
            </div>
          </div>

          {/* 2. 학교급 선택 */}
          <div className="mobile-sheet-section">
            <span className="mobile-sheet-label">학교급</span>
            <div className="mobile-sheet-chips">
              {schoolLevels.map((lvl) => (
                <button
                  key={lvl}
                  className={`mobile-sheet-chip ${selectedSchoolLevel === lvl ? 'active' : ''}`}
                  onClick={() => setSelectedSchoolLevel(lvl)}
                >
                  {lvl === '전체' ? '모든 학교급' : lvl}
                  {selectedSchoolLevel === lvl && <Check size={12} style={{ marginLeft: '3px' }} />}
                </button>
              ))}
            </div>
          </div>

          {/* 3. 기간 선택 */}
          <div className="mobile-sheet-section">
            <span className="mobile-sheet-label">수집 기간</span>
            <div className="mobile-sheet-chips">
              {daysList.map((dayItem) => (
                <button
                  key={dayItem.label}
                  className={`mobile-sheet-chip ${selectedDaysAgo === dayItem.value ? 'active' : ''}`}
                  onClick={() => setSelectedDaysAgo(dayItem.value)}
                >
                  {dayItem.label}
                  {selectedDaysAgo === dayItem.value && <Check size={12} style={{ marginLeft: '3px' }} />}
                </button>
              ))}
            </div>
          </div>

          {/* 4. 정렬 방식 */}
          <div className="mobile-sheet-section">
            <span className="mobile-sheet-label">정렬 기준</span>
            <div className="mobile-sheet-chips">
              <button
                className={`mobile-sheet-chip ${sortOrder === 'latest' ? 'active' : ''}`}
                onClick={() => setSortOrder('latest')}
              >
                최신순
              </button>
              <button
                className={`mobile-sheet-chip ${sortOrder === 'importance' ? 'active' : ''}`}
                onClick={() => setSortOrder('importance')}
              >
                중요도순 (상위)
              </button>
              <button
                className={`mobile-sheet-chip ${sortOrder === 'oldest' ? 'active' : ''}`}
                onClick={() => setSortOrder('oldest')}
              >
                오래된순
              </button>
            </div>
          </div>
        </div>

        {/* 시트 푸터 */}
        <div className="mobile-sheet-footer">
          <button className="btn-sheet-reset" onClick={onReset}>
            <RotateCcw size={13} />
            <span>초기화</span>
          </button>
          <button className="btn-sheet-apply" onClick={onClose}>
            <span>적용하기</span>
          </button>
        </div>
      </div>
    </div>
  );
}
