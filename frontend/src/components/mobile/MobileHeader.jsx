import React, { useState } from 'react';
import { 
  Search, 
  X, 
  RefreshCw, 
  Building2, 
  Sun, 
  Moon,
  Settings
} from 'lucide-react';

export default function MobileHeader({
  onLogoClick,
  searchQuery,
  setSearchQuery,
  onCollect,
  isCollecting,
  theme,
  toggleTheme,
  onOpenApiKeyModal,
  hasApiKey = false,
  activeView = "feed"
}) {
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  return (
    <header className="mobile-header-root">
      {/* 1. 상단 기본 52px 바 */}
      <div className="mobile-header-bar">
        {/* 로고 */}
        <div 
          className="mobile-header-brand" 
          onClick={() => {
            setIsSearchExpanded(false);
            onLogoClick();
          }}
        >
          <div className="brand-logo-symbol" style={{ width: '28px', height: '28px', borderRadius: '7px', backgroundColor: 'var(--save-gov-navy, #0b2545)', color: '#ffffff' }}>
            <Building2 size={16} />
          </div>
          <span style={{ fontSize: '14.5px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--save-text-primary)' }}>
            K-EPASS 교육정책
          </span>
        </div>

        {/* 우측 컴팩트 아이콘 3종 */}
        <div className="mobile-header-icons">
          {/* 검색 토글 버튼 */}
          <button
            className={`mobile-icon-btn ${isSearchExpanded ? 'active' : ''}`}
            onClick={() => setIsSearchExpanded(!isSearchExpanded)}
            title="검색창 열기/닫기"
            aria-label="검색 토글"
          >
            {isSearchExpanded ? <X size={17} /> : <Search size={17} />}
          </button>

          {/* 분석 엔진 설정 버튼 */}
          <button
            type="button"
            className={`mobile-icon-btn ${activeView === 'settings' ? 'active' : ''}`}
            onClick={onOpenApiKeyModal}
            title="분석 엔진 관리 센터"
            aria-label="분석 엔진 설정"
            style={{ position: 'relative', cursor: 'pointer' }}
          >
            <Settings size={16} />
            <span style={{
              position: 'absolute',
              top: '6px',
              right: '6px',
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              backgroundColor: hasApiKey ? 'var(--save-semantic-green)' : 'var(--save-text-muted)'
            }}></span>
          </button>

          {/* 데이터 동기화 버튼 */}
          <button
            className="mobile-icon-btn"
            onClick={onCollect}
            disabled={isCollecting}
            title="최신 보도자료 데이터 동기화"
            aria-label="데이터 동기화"
          >
            <RefreshCw size={16} className={isCollecting ? 'icon-spin' : ''} />
          </button>

          {/* 테마 토글 버튼 */}
          <button
            className="mobile-icon-btn"
            onClick={toggleTheme}
            title="테마 전환"
            aria-label="테마 전환"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </div>

      {/* 2. 확장 검색 바 (검색 아이콘 터치 시 활성화) */}
      {isSearchExpanded && (
        <div className="mobile-search-expand-panel">
          <div className="mobile-search-input-wrap">
            <Search size={14} style={{ color: 'var(--save-text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              autoFocus
              className="mobile-search-input"
              placeholder="정책 검색 (늘봄, AI교과서, 무전공...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button 
                type="button" 
                className="gnb-search-clear" 
                onClick={() => setSearchQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button 
            type="button" 
            className="mobile-search-cancel-btn"
            onClick={() => setIsSearchExpanded(false)}
          >
            닫기
          </button>
        </div>
      )}
    </header>
  );
}
