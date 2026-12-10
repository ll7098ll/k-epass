import React from 'react';
import { 
  Search, 
  X, 
  RefreshCw, 
  FileText, 
  Building2, 
  Settings,
  Sun, 
  Moon 
} from 'lucide-react';

export default function PCHeader({
  onLogoClick,
  searchQuery,
  setSearchQuery,
  onCollect,
  isCollecting,
  onGenerateReport,
  isGenerating,
  theme,
  toggleTheme,
  totalChannels = 28,
  onOpenApiKeyModal,
  hasApiKey = false,
  currentModel = "gemini-3.5-flash-lite",
  activeView = "feed"
}) {
  return (
    <header className="top-gnb pc-header-only">
      <div className="top-gnb-inner">
        {/* 1. 브랜드 로고 */}
        <div className="gnb-brand" onClick={onLogoClick} title="K-EPASS 홈으로 이동">
          <div className="brand-logo-symbol" style={{ backgroundColor: 'var(--save-gov-navy, #0b2545)', color: '#ffffff' }}>
            <Building2 size={20} />
          </div>
          <div className="brand-text-wrap">
            <div className="brand-name" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>교육정책 분석평가 지원시스템</span>
              <span style={{ 
                fontSize: '11px', 
                fontWeight: 700, 
                padding: '1px 5px', 
                borderRadius: '3px', 
                backgroundColor: 'var(--save-primary-blue-soft)', 
                color: 'var(--save-primary-blue)' 
              }}>K-EPASS</span>
            </div>
            <span className="brand-sub">대한민국 교육정책 통합 분석 및 모니터링 포털</span>
          </div>
        </div>

        {/* 2. 중앙 560px 넉넉한 검색창 */}
        <div className="gnb-search-wrap">
          <div className="gnb-search-box">
            <Search size={15} className="gnb-search-icon" />
            <input
              type="text"
              className="gnb-search-input"
              placeholder="정책명, 소관 부서, 주요 키워드(늘봄학교, AI교과서, 유보통합 등) 검색"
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

        {/* 3. 우측 데이터 동기화, 동향 보고서 생성, 분석 엔진 설정, 테마 토글 */}
        <div className="gnb-actions">
          <div className="live-channel-pill" title="교육부, 전국 16개 시도교육청, 해외 11개국 실시간 연계">
            <span className="pulse-dot"></span>
            <span>28개 기관 연계</span>
          </div>

          <button
            className="btn-gnb-action collect"
            onClick={onCollect}
            disabled={isCollecting || isGenerating}
            title="교육부 및 16개 시도교육청 최신 보도자료 데이터 동기화"
          >
            <RefreshCw size={13} className={isCollecting ? 'icon-spin' : ''} />
            <span>{isCollecting ? '동기화 중...' : '데이터 동기화'}</span>
          </button>

          <button
            className="btn-gnb-action report"
            onClick={onGenerateReport}
            disabled={isCollecting || isGenerating}
            title="최신 수집 정책을 종합하여 정책 동향 종합 분석 보고서 생성"
          >
            <FileText size={13} className={isGenerating ? 'icon-spin' : ''} />
            <span>{isGenerating ? '보고서 작성 중...' : '동향 보고서 생성'}</span>
          </button>

          {/* AI 분석 엔진 및 모델 설정 버튼 */}
          <button
            type="button"
            className={`btn-gnb-action ai-settings ${hasApiKey ? 'has-key' : ''} ${activeView === 'settings' ? 'active' : ''}`}
            onClick={onOpenApiKeyModal}
            title={`분석 엔진 관리 센터 (현재: ${currentModel}, ${hasApiKey ? '개인 키 활성' : '스마트 룰 모드'})`}
          >
            <Settings size={13} />
            <span>엔진 설정</span>
          </button>

          {/* 테마 토글 버튼 */}
          <button
            className="btn-refresh-feed"
            onClick={toggleTheme}
            title={`화면 모드 전환 (현재: ${theme === 'dark' ? '다크 모드' : '라이트 모드'})`}
            aria-label="화면 모드 전환"
            style={{ width: '34px', height: '34px' }}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </header>
  );
}
