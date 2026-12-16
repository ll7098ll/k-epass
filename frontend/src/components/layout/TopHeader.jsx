import React, { useState } from 'react';
import { Search, X, Sun, Moon, List, Compass, FileText, Radio, Bell, Bot } from 'lucide-react';
import BrandLogo from '../brand/BrandLogo';
import { AppTooltip } from '../ui/Tooltip';
import { Button } from '../ui/Button';
import { cn } from '../../lib/cn';

const NAV_ITEMS = [
  { id: 'feed', label: '정책 목록', icon: List },
  { id: 'trends', label: '동향', icon: Compass },
  { id: 'reports', label: '보고서', icon: FileText },
];

export default function TopHeader({
  activeView,
  setActiveView,
  onLogoClick,
  searchQuery,
  setSearchQuery,
  onOpenCommand,
  isCollecting,
  theme,
  toggleTheme,
  autoCollectEnabled = true,
  liveSavedCount = 0,
  onOpenCollect,
  unreadAlertCount = 0,
  onOpenWatch,
  onOpenAi,
  isMobile = false,
}) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const handleSearchChange = (val) => {
    setSearchQuery(val);
    if (val.trim() && activeView === 'reports') {
      setActiveView('feed');
    }
  };

  return (
    <>
      <header
        className={cn(
          'top-header fixed inset-x-0 top-0 z-[100] h-[var(--header-height)]',
          'bg-[var(--bg-glass)] backdrop-blur-xl backdrop-saturate-150',
          'border-b border-[var(--border-default)]'
        )}
      >
        <div className="mx-auto flex h-full w-full max-w-[var(--container-max-width)] items-center justify-between gap-3 px-4 sm:px-6">
          {/* 1. 통합 브랜드 CI: K-Beacon Prism + K-EPASS | 교육정책 */}
          <button
            type="button"
            onClick={onLogoClick}
            title="정책 목록 처음으로"
            className="group inline-flex shrink-0 items-center rounded-[10px] py-1 pr-1.5 transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <BrandLogo compact={isMobile} size={isMobile ? 28 : 30} isLive={isCollecting} />
          </button>

          {/* 2. 중앙 3탭 세그먼트 캡슐 내비게이션 (슬라이딩 필 애니메이션) */}
          <nav
            aria-label="주요 메뉴"
            className="hidden md:flex items-center gap-0.5 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/85 p-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[13px] font-medium transition-all duration-180 whitespace-nowrap',
                    isActive
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold border border-[var(--border-default)] shadow-[var(--shadow-xs)]'
                      : 'border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Icon
                    size={14}
                    strokeWidth={isActive ? 2.2 : 1.8}
                    className={cn('relative z-10', isActive && 'text-[var(--accent)]')}
                  />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* 3. 우측 유틸리티: 인라인 검색 + ⌘K 트리거 · 실시간 수집 · 테마 전환 */}
          <div className="flex shrink-0 items-center gap-2">
            {/* 데스크톱 검색창 + ⌘K */}
            <div
              className={cn(
                'hidden md:flex items-center gap-2 h-9 w-[228px] lg:w-[258px] rounded-[10px] px-2.5',
                'border border-[var(--border-default)] bg-[var(--bg-input)]',
                'transition-[width,border-color,background-color,box-shadow] duration-180',
                'focus-within:w-[292px] focus-within:bg-[var(--bg-surface)] focus-within:border-[var(--accent)] focus-within:ring-3 focus-within:ring-[var(--accent-ring)]'
              )}
            >
              <Search size={14} className="shrink-0 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="정책·기관·키워드 검색"
                aria-label="정책 검색"
                className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="검색어 지우기"
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X size={12} />
                </button>
              ) : (
                <AppTooltip content="빠른 명령 · 검색 열기" shortcut="⌘K">
                  <button
                    type="button"
                    onClick={onOpenCommand}
                    className="inline-flex shrink-0 items-center rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    ⌘K
                  </button>
                </AppTooltip>
              )}
            </div>

            {/* 모바일 검색 토글 */}
            {isMobile && (
              <Button
                variant="secondary"
                size="icon"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="검색"
              >
                {mobileSearchOpen ? <X size={16} /> : <Search size={16} />}
              </Button>
            )}

            {/* 실시간 수집 상태 & 제어 센터 버튼 */}
            <AppTooltip content="42개 채널 자료 수집 및 자동 주기 설정">
              <button
                type="button"
                onClick={onOpenCollect}
                className={cn(
                  'inline-flex h-9 items-center gap-2 rounded-[10px] px-3 text-[12.5px] font-semibold transition-all whitespace-nowrap',
                  'border shadow-[var(--shadow-xs)]',
                  isCollecting
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                )}
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  {(isCollecting || autoCollectEnabled) && (
                    <span
                      className={cn(
                        'absolute inline-flex h-full w-full rounded-full opacity-75',
                        isCollecting
                          ? 'animate-ping bg-[var(--accent)]'
                          : 'bg-[var(--signal)]'
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      'relative inline-flex h-2 w-2 rounded-full',
                      isCollecting
                        ? 'bg-[var(--accent)]'
                        : autoCollectEnabled
                          ? 'bg-[var(--signal)]'
                          : 'bg-[var(--text-dim)]'
                    )}
                  />
                </span>
                <span className="tabular-nums">
                  {isCollecting
                    ? `수집 중${liveSavedCount > 0 ? ` +${liveSavedCount}` : ''}`
                    : liveSavedCount > 0
                      ? `수집 +${liveSavedCount}`
                      : '수집'}
                </span>
                {isCollecting && <Radio size={12.5} className="animate-pulse shrink-0" />}
              </button>
            </AppTooltip>

            {/* 워치리스트 알림 센터 버튼 */}
            {onOpenWatch && (
              <AppTooltip content="워치리스트 · 실시간 알림 센터">
                <button
                  type="button"
                  onClick={onOpenWatch}
                  aria-label="워치리스트 알림 센터"
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Bell size={15} />
                  {unreadAlertCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--status-alert)] px-1 text-[10px] font-bold text-white tabular-nums">
                      {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
                    </span>
                  )}
                </button>
              </AppTooltip>
            )}

            {/* 정책 어시스턴트 (로컬 AI · MCP) 버튼 */}
            {onOpenAi && (
              <AppTooltip content="정책 Q&A 어시스턴트 · 로컬 AI & MCP 설정">
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={onOpenAi}
                  aria-label="정책 어시스턴트 열기"
                >
                  <Bot size={15.5} className="text-[var(--accent)]" />
                </Button>
              </AppTooltip>
            )}

            {/* 라이트 / 다크 테마 토글 */}
            <AppTooltip content={theme === 'dark' ? '밝은 화면으로 전환' : '어두운 화면으로 전환'}>
              <Button
                variant="secondary"
                size="icon"
                onClick={toggleTheme}
                aria-label="화면 테마 전환"
              >
                {theme === 'dark' ? (
                  <Sun size={15.5} className="text-[var(--status-warm)]" />
                ) : (
                  <Moon size={15.5} />
                )}
              </Button>
            </AppTooltip>
          </div>
        </div>
      </header>

      {/* 모바일 슬라이드 검색 드로어 */}
      {isMobile && mobileSearchOpen && (
        <div className="fixed inset-x-0 top-[var(--header-height)] z-[99] flex items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-glass)] px-3.5 py-2.5 backdrop-blur-xl shadow-[var(--shadow-sm)]">
          <div className="flex flex-1 items-center gap-2 h-9 rounded-[10px] border border-[var(--accent)] bg-[var(--bg-surface)] px-3 ring-2 ring-[var(--accent-ring)]">
            <Search size={14} className="shrink-0 text-[var(--accent)]" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="정책·기관·키워드 검색"
              className="w-full min-w-0 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="검색어 지우기"
                className="text-[var(--text-muted)]"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={() => setMobileSearchOpen(false)}>
            닫기
          </Button>
        </div>
      )}
    </>
  );
}
