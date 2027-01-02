import React, { useState } from 'react';
import { Search, X, Sun, Moon, Bell, Bot, Pause, Play } from 'lucide-react';
import { BrandMark } from '../brand/BrandLogo';
import OrbitalRing from '../hud/OrbitalRing';
import ChannelLedStrip from '../hud/ChannelLedStrip';
import { AppTooltip } from '../ui/Tooltip';
import { cn } from '../../lib/cn';

const VIEW_CODE_MAP = {
  command: 'CMD · RADAR',
  feed: 'FEED · STREAM',
  intel: 'INTEL · SPATIAL',
  reports: 'BRIEF · DOC',
};

/**
 * 상단 44px 울트라 슬림 텔레메트리 헤더 (버튼 최소화 · 아이콘 & 텔레메트리 중심)
 */
export default function TopHeader({
  activeView,
  setActiveView,
  onLogoClick,
  searchQuery,
  setSearchQuery,
  onOpenCommand,
  isCollecting,
  liveProgress = { scanned: 0, total: 42, added: 0 },
  theme,
  toggleTheme,
  calmMode = false,
  onToggleCalm,
  liveSavedCount = 0,
  channelHealth = null,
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

  const scanRatio =
    isCollecting && liveProgress.total > 0
      ? liveProgress.scanned / liveProgress.total
      : null;

  return (
    <>
      <header
        className={cn(
          'hud-header top-header shrink-0 z-[100] h-[var(--header-height)] w-full',
          'bg-[var(--bg-void)]/92 backdrop-blur-xl',
          'border-b border-[var(--border-default)]'
        )}
      >
        <div className="flex h-full w-full items-center justify-between gap-2 px-2.5 sm:px-3.5">
          {/* 1. 좌측: 브랜드 엠블럼 + 현재 모듈 코드 */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onLogoClick}
              title="상황실 관제 처음으로"
              className="group inline-flex items-center gap-2 rounded-[8px] py-0.5 pr-1 transition-opacity hover:opacity-95"
            >
              <BrandMark size={24} isLive={isCollecting} />
              <span className="font-mono text-[13px] font-extrabold tracking-[0.04em] text-[var(--text-primary)] leading-none">
                K-EPASS
              </span>
            </button>
            <span className="hidden sm:inline-block h-3.5 w-px bg-[var(--border-strong)]" aria-hidden="true" />
            <span className="hidden sm:inline-flex items-center gap-1.5 hud-mono-label text-[var(--accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              <span>{VIEW_CODE_MAP[activeView] || 'CMD'}</span>
            </span>
          </div>

          {/* 2. 중앙: 통합 검색 & ⌘K 커맨드 오브 바 */}
          <div className="hidden md:flex flex-1 max-w-[440px] items-center">
            <div
              className={cn(
                'flex w-full items-center gap-2 h-7.5 rounded-[8px] px-2.5',
                'border border-[var(--border-default)] bg-[var(--bg-input)]/90',
                'transition-[border-color,background-color,box-shadow] duration-150',
                'focus-within:bg-[var(--bg-surface)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]'
              )}
            >
              <Search size={13} className="shrink-0 text-[var(--text-muted)]" />
              <input
                id="kepass-global-search"
                name="q"
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="정책 · 기관 · 키워드 검색 또는 ⌘K 명령..."
                aria-label="정책 검색"
                className="w-full min-w-0 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="검색어 지우기"
                  className="inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X size={11.5} />
                </button>
              ) : (
                <AppTooltip content="통합 명령 팔레트 열기" shortcut="⌘K">
                  <button
                    type="button"
                    onClick={onOpenCommand}
                    className="inline-flex shrink-0 items-center rounded-[4px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--text-muted)] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
                  >
                    ⌘K
                  </button>
                </AppTooltip>
              )}
            </div>
          </div>

          {/* 3. 우측: 42-LED 스트립 + 오비탈 수집 링 + 알림 + 모션/테마 아이콘 */}
          <div className="flex shrink-0 items-center gap-1.5">
            {isMobile && (
              <button
                type="button"
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="검색"
                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
              >
                {mobileSearchOpen ? <X size={14} /> : <Search size={14} />}
              </button>
            )}

            <ChannelLedStrip
              channelHealth={channelHealth}
              isCollecting={isCollecting}
              scannedSources={liveProgress.scanned}
              onClick={onOpenCollect}
            />

            {/* 오비탈 수집 링 트리거 */}
            <AppTooltip content={isCollecting ? `수집 스캔 중 (${liveProgress.scanned}/${liveProgress.total})` : '42개 채널 수집 관제'}>
              <button
                type="button"
                onClick={onOpenCollect}
                aria-label="수집 관제 센터 열기"
                className={cn(
                  'inline-flex h-7.5 items-center gap-1.5 rounded-[8px] px-1.5 transition-colors border',
                  isCollecting
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                )}
              >
                <OrbitalRing size={20} active={isCollecting} progress={scanRatio} />
                {(isCollecting || liveSavedCount > 0) && (
                  <span className="font-mono text-[10.5px] font-bold tabular-nums pr-0.5">
                    {isCollecting
                      ? `${liveProgress.scanned}/${liveProgress.total}`
                      : `+${liveSavedCount}`}
                  </span>
                )}
              </button>
            </AppTooltip>

            {/* 워치리스트 알림 벨 */}
            {onOpenWatch && (
              <AppTooltip content="워치리스트 시그널 알림">
                <button
                  type="button"
                  onClick={onOpenWatch}
                  aria-label="워치리스트 알림 센터"
                  className="relative inline-flex h-7.5 w-7.5 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <Bell size={14} />
                  {unreadAlertCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--status-alert)] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
                    </span>
                  )}
                </button>
              </AppTooltip>
            )}

            {/* 모바일 AI 트리거 (데스크톱은 좌측 레일에 배치) */}
            {isMobile && onOpenAi && (
              <button
                type="button"
                onClick={onOpenAi}
                aria-label="정책 AI 열기"
                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent)]"
              >
                <Bot size={14} />
              </button>
            )}

            {/* Calm Mode (모션 정지/재생) 모바일·데스크톱 공용 퀵 토글 */}
            {onToggleCalm && (
              <AppTooltip content={calmMode ? '라이브 모션 재생' : '모션 정지 (Calm 모드)'}>
                <button
                  type="button"
                  onClick={onToggleCalm}
                  aria-label={calmMode ? '라이브 모션 재생' : '라이브 모션 일시정지'}
                  className={cn(
                    'inline-flex h-7.5 w-7.5 items-center justify-center rounded-[8px] border transition-colors',
                    calmMode
                      ? 'border-[var(--status-warm)]/40 bg-[var(--status-warm-soft)] text-[var(--status-warm)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {calmMode ? <Play size={12.5} /> : <Pause size={12.5} />}
                </button>
              </AppTooltip>
            )}

            {/* 다크 HUD ↔ 라이트 택티컬 전환 */}
            <AppTooltip content={theme === 'dark' ? '라이트 택티컬 테마' : '다크 상황실 HUD'}>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="화면 테마 전환"
                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                {theme === 'dark' ? (
                  <Sun size={13.5} className="text-[var(--status-warm)]" />
                ) : (
                  <Moon size={13.5} />
                )}
              </button>
            </AppTooltip>
          </div>
        </div>
      </header>

      {/* 모바일 슬라이드 검색 바 */}
      {isMobile && mobileSearchOpen && (
        <div className="fixed inset-x-0 top-[var(--header-height)] z-[99] flex items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-glass-strong)] px-3 py-2 backdrop-blur-xl">
          <div className="flex flex-1 items-center gap-2 h-8 rounded-[8px] border border-[var(--accent)] bg-[var(--bg-input)] px-2.5">
            <Search size={13.5} className="shrink-0 text-[var(--accent)]" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="정책·기관·키워드 검색..."
              className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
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
        </div>
      )}
    </>
  );
}
