import React from 'react';
import { 
  Search, 
  X, 
  RefreshCw, 
  Sparkles, 
  Compass, 
  Sun, 
  Moon
} from 'lucide-react';

export default function TopHeader({
  onLogoClick,
  searchQuery,
  setSearchQuery,
  onCollect,
  isCollecting,
  onGenerateReport,
  isGenerating,
  theme,
  toggleTheme,
  totalChannels = 28
}) {
  return (
    <header className="top-gnb">
      <div className="top-gnb-inner">
        {/* 1. 브랜드 로고: 에듀레이더 (EduRadar) */}
        <div className="gnb-brand" onClick={onLogoClick} title="에듀레이더 홈으로">
          <div className="brand-logo-symbol">
            <Compass size={20} />
          </div>
          <div className="brand-text-wrap">
            <div className="brand-name">
              에듀레이더
            </div>
            <span className="brand-sub">대한민국 교육정책 실시간 레이더</span>
          </div>
        </div>

        {/* 2. 중앙 통합 검색창 */}
        <div className="gnb-search-wrap">
          <div className="gnb-search-box">
            <Search size={15} className="gnb-search-icon" />
            <input
              type="text"
              className="gnb-search-input"
              placeholder="교육정책 검색 (늘봄학교, AI교과서, 무전공, 고교학점제...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button 
                type="button" 
                className="gnb-search-clear" 
                onClick={() => setSearchQuery('')}
                title="검색어 지우기"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* 3. 우측 실시간 수집, AI 리포트 생성 및 테마 토글 */}
        <div className="gnb-actions">
          <div className="live-channel-pill" title="교육부, 전국 16개 시도교육청, 해외 11개국 실시간 연동">
            <span className="pulse-dot"></span>
            <span>{totalChannels}개 기관 LIVE</span>
          </div>

          <button
            className="btn-gnb-action collect"
            onClick={onCollect}
            disabled={isCollecting || isGenerating}
            title="교육부 및 16개 시도교육청 공식 보도자료 실시간 수집"
          >
            <RefreshCw size={13} className={isCollecting ? 'icon-spin' : ''} />
            <span>{isCollecting ? '수집 중...' : '실시간 수집'}</span>
          </button>

          <button
            className="btn-gnb-action report"
            onClick={onGenerateReport}
            disabled={isCollecting || isGenerating}
            title="최신 수집 정책을 종합하여 AI 심층 리포트 생성"
          >
            <Sparkles size={13} className={isGenerating ? 'icon-spin' : ''} />
            <span>{isGenerating ? '집필 중...' : 'AI 리포트'}</span>
          </button>

          {/* 테마 스위처 (라이트 / 다크) */}
          <button
            className="btn-refresh-feed"
            onClick={toggleTheme}
            title={`테마 변경 (현재: ${theme === 'dark' ? '다크 모드' : '라이트 모드'})`}
            aria-label="테마 전환"
            style={{ width: '34px', height: '34px' }}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}
