import React, { useState, useEffect } from 'react';
import {
  Search,
  X,
  Sun,
  Moon,
  Radar,
  List,
  Network,
  FileText,
  Radio,
  Bell,
  Bot,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BrandMark } from '../brand/BrandLogo';
import { AppTooltip } from '../ui/Tooltip';
import { Button } from '../ui/Button';
import { IS_STATIC_MODE } from '../../api/client';
import { cn } from '../../lib/cn';

const NAV_ITEMS = [
  { id: 'ops', label: '상황실', code: '1', icon: Radar },
  { id: 'feed', label: '정책 피드', code: '2', icon: List },
  { id: 'trends', label: '분석실', code: '3', icon: Network },
  { id: 'reports', label: '보고서', code: '4', icon: FileText },
];

function formatMissionClocks(date) {
  const kst = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);

  const utc = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

  return { kst, utc };
}

export default function CommandBar({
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
  autoCollectEnabled = true,
  liveSavedCount = 0,
  onOpenCollect,
  unreadAlertCount = 0,
  onOpenWatch,
  onOpenAi,
  motionPaused = false,
  onToggleMotion,
  sfxEnabled = false,
  onToggleSfx,
  isMobile = false,
}) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [clock, setClock] = useState(() => formatMissionClocks(new Date()));

  useEffect(() => {
    const interval = setInterval(() => {
      setClock(formatMissionClocks(new Date()));
    }, motionPaused ? 15000 : 1000);
    return () => clearInterval(interval);
  }, [motionPaused]);

  const handleSearchChange = (val) => {
    setSearchQuery(val);
    if (val.trim() && activeView === 'reports') {
      setActiveView('feed');
    }
  };

  const progressPct =
    liveProgress.total > 0
      ? Math.min(100, Math.round((liveProgress.scanned / liveProgress.total) * 100))
      : 0;

  return (
    <>
      <header
        className={cn(
          'command-bar fixed inset-x-0 top-0 z-[100] h-[var(--header-height)]',
          'bg-[var(--bg-hud)] backdrop-blur-xl backdrop-saturate-150',
          'border-b border-[var(--border-default)]'
        )}
      >
        <div className="flex h-full w-full items-center justify-between gap-2 px-3 sm:px-4">
          {/* 1. J.A.R.V.I.S. 코어 오비탈 브랜드 CI */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onLogoClick}
              title="통합 상황실 초기화"
              className="group inline-flex shrink-0 items-center gap-2.5 rounded-[10px] py-1 pr-1.5 transition-opacity hover:opacity-95"
            >
              <span className="relative flex h-8 w-8 items-center justify-center">
                {/* 회전 오비탈 HUD 링 */}
                <svg
                  viewBox="0 0 38 38"
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute -inset-[3px] h-[38px] w-[38px] text-[var(--accent)]',
                    isCollecting ? 'hud-orbit-fast' : 'hud-orbit-slow'
                  )}
                >
                  <circle
                    cx="19"
                    cy="19"
                    r="17.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    strokeDasharray="16 8 4 8"
                    strokeOpacity="0.65"
                  />
                </svg>
                <BrandMark size={26} isLive={isCollecting} />
              </span>

              <span className="inline-flex flex-col items-start leading-none">
                <span className="flex items-center gap-1.5">
                  <span className="text-[14.5px] font-extrabold tracking-[-0.03em] text-[var(--text-primary)]">
                    K-EPASS
                  </span>
                  {!isMobile && (
                    <span className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1 py-[1px] font-mono text-[9px] font-bold tracking-[0.06em] text-[var(--accent)]">
                      {theme === 'dark' ? 'OPS' : 'LAB'}
                    </span>
                  )}
                </span>
                {!isMobile && (
                  <span className="mt-0.5 font-mono text-[9.5px] tracking-[0.05em] text-[var(--text-muted)]">
                    EDU POLICY COMMAND
                  </span>
                )}
              </span>
            </button>

            {/* 2. 4대 작전 모듈 전술 네비게이션 */}
            <nav
              aria-label="주요 작전 모드"
              className="hidden md:flex items-center gap-0.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/80 p-0.5"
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
                      'relative inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 lg:px-3 text-[12.5px] font-medium transition-all duration-150 whitespace-nowrap',
                      isActive
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold border border-[var(--accent-border)] shadow-[var(--shadow-xs)]'
                        : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'
                    )}
                  >
                    <Icon
                      size={13.5}
                      strokeWidth={isActive ? 2.2 : 1.8}
                      className={cn(isActive && 'text-[var(--accent)]')}
                    />
                    <span>{item.label}</span>
                    <kbd className="hidden xl:inline-flex h-4 min-w-[15px] items-center justify-center rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 font-mono text-[9.5px] font-semibold text-[var(--text-muted)]">
                      {item.code}
                    </kbd>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* 3. 우측 텔레메트리 시계 + 커맨드 콘솔 + 제어 유틸 */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* KST / UTC 듀얼 미션 클락 */}
            <div
              className="hidden 2xl:flex items-center gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-2.5 py-1 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]"
              aria-label="실시간 관제 시각"
            >
              <span className="inline-flex items-center gap-1">
                <span className="text-[9.5px] font-bold text-[var(--accent)]">KST</span>
                <span className="font-semibold text-[var(--text-primary)]">{clock.kst}</span>
              </span>
              <span className="h-3 w-px bg-[var(--border-default)]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                <span className="text-[9.5px] font-bold">UTC</span>
                <span>{clock.utc}</span>
              </span>
            </div>

            {/* 인라인 검색 & ⌘K 자비스 커맨드 콘솔 */}
            <div
              className={cn(
                'hidden lg:flex items-center gap-1.5 h-8.5 w-[188px] xl:w-[228px] rounded-[9px] px-2.5',
                'border border-[var(--border-default)] bg-[var(--bg-input)]',
                'transition-[width,border-color,background-color,box-shadow] duration-180',
                'focus-within:w-[264px] focus-within:bg-[var(--bg-surface)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]'
              )}
            >
              <Search size={13.5} className="shrink-0 text-[var(--text-muted)]" />
              <input
                id="command-search-input"
                name="q"
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="정책·지역·키워드 또는 /명령"
                aria-label="정책 검색"
                className="w-full min-w-0 bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="검색어 지우기"
                  className="inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X size={11} />
                </button>
              ) : (
                <AppTooltip content="J.A.R.V.I.S. 커맨드 콘솔 열기" shortcut="⌘K">
                  <button
                    type="button"
                    onClick={onOpenCommand}
                    className="inline-flex shrink-0 items-center rounded-[5px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)] hover:border-[var(--accent-border)] hover:text-[var(--accent)]"
                  >
                    ⌘K
                  </button>
                </AppTooltip>
              )}
            </div>

            {/* 모바일 / 태블릿 검색 버튼 */}
            <div className="flex lg:hidden items-center gap-1">
              <Button
                variant="secondary"
                size="icon"
                className="h-8.5 w-8.5"
                onClick={() => (isMobile ? setMobileSearchOpen((v) => !v) : onOpenCommand())}
                aria-label="검색 및 명령"
              >
                {mobileSearchOpen ? <X size={15} /> : <Search size={15} />}
              </Button>
            </div>

            {/* 42채널 실시간 수집 상태 캡슐 */}
            <AppTooltip
              content={
                IS_STATIC_MODE
                  ? 'GitHub Actions 30분 주기 42개 채널 자동 수집 상태'
                  : '42개 채널 실시간 수집 실행 및 오토세이브 설정'
              }
            >
              <button
                type="button"
                onClick={onOpenCollect}
                className={cn(
                  'relative inline-flex h-8.5 items-center gap-1.5 overflow-hidden rounded-[9px] px-2.5 text-[11.5px] font-semibold transition-all whitespace-nowrap',
                  'border shadow-[var(--shadow-xs)]',
                  isCollecting
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]'
                )}
              >
                {isCollecting && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--accent)]/15 transition-[width] duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                )}
                <span className="relative flex h-2 w-2 shrink-0">
                  {!motionPaused && (isCollecting || autoCollectEnabled) && (
                    <span
                      className={cn(
                        'hud-pulse-ring absolute inline-flex h-full w-full rounded-full',
                        isCollecting ? 'bg-[var(--accent)]' : 'bg-[var(--signal)]'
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
                <span className="relative z-10 font-mono text-[11px] tabular-nums">
                  {isCollecting
                    ? `SCAN ${liveProgress.scanned}/${liveProgress.total}`
                    : liveSavedCount > 0
                      ? `42CH +${liveSavedCount}`
                      : IS_STATIC_MODE
                        ? '42CH SNAP'
                        : '42CH LIVE'}
                </span>
                {isCollecting && <Radio size={12} className="relative z-10 shrink-0" />}
              </button>
            </AppTooltip>

            {/* WCAG 2.2.2 모션 일시정지/재개 토글 */}
            {onToggleMotion && (
              <AppTooltip
                content={
                  motionPaused
                    ? '상황실 실시간 애니메이션 재개'
                    : '상황실 애니메이션 일시정지 (차분한 읽기 모드)'
                }
              >
                <button
                  type="button"
                  onClick={onToggleMotion}
                  aria-label={motionPaused ? '실시간 모션 재개' : '실시간 모션 일시정지'}
                  className={cn(
                    'hidden sm:inline-flex h-8.5 items-center gap-1 rounded-[9px] border px-2 font-mono text-[10.5px] font-bold transition-colors',
                    motionPaused
                      ? 'border-[var(--status-warm)]/40 bg-[var(--status-warm-soft)] text-[var(--status-warm)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {motionPaused ? <Play size={12} /> : <Pause size={12} />}
                  <span className="hidden xl:inline">{motionPaused ? 'PAUSED' : 'MOTION'}</span>
                </button>
              </AppTooltip>
            )}

            {/* 선택형 HUD 미세 효과음 토글 (기본 OFF) */}
            {onToggleSfx && (
              <AppTooltip content={sfxEnabled ? 'HUD 효과음 끄기' : 'HUD 미세 효과음 켜기'}>
                <button
                  type="button"
                  onClick={onToggleSfx}
                  aria-label={sfxEnabled ? 'HUD 효과음 끄기' : 'HUD 효과음 켜기'}
                  className={cn(
                    'hidden md:inline-flex h-8.5 w-8.5 items-center justify-center rounded-[9px] border transition-colors',
                    sfxEnabled
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {sfxEnabled ? <Volume2 size={14.5} /> : <VolumeX size={14.5} />}
                </button>
              </AppTooltip>
            )}

            {/* 워치리스트 경보 벨 */}
            {onOpenWatch && (
              <AppTooltip content="워치리스트 · 실시간 경보 센터">
                <button
                  type="button"
                  onClick={onOpenWatch}
                  aria-label="워치리스트 알림 센터"
                  className="relative inline-flex h-8.5 w-8.5 items-center justify-center rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                >
                  <Bell size={14.5} />
                  {unreadAlertCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--status-alert)] px-1 font-mono text-[9.5px] font-bold text-white tabular-nums">
                      {unreadAlertCount > 9 ? '9+' : unreadAlertCount}
                    </span>
                  )}
                </button>
              </AppTooltip>
            )}

            {/* 로컬 AI · MCP 어시스턴트 */}
            {onOpenAi && (
              <AppTooltip content="정책 Q&A · 로컬 AI & MCP 연동">
                <button
                  type="button"
                  onClick={onOpenAi}
                  aria-label="정책 AI 어시스턴트 열기"
                  className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
                >
                  <Bot size={15} />
                </button>
              </AppTooltip>
            )}

            {/* DAYLIGHT LAB (라이트 기본) ↔ OBSIDIAN OPS (다크) 아이리스 테마 토글 */}
            <AppTooltip
              content={
                theme === 'dark'
                  ? 'DAYLIGHT LAB (라이트 관제)로 전환'
                  : 'OBSIDIAN OPS (다크 상황실)로 전환'
              }
              shortcut="T"
            >
              <button
                type="button"
                onClick={(e) => toggleTheme(e)}
                aria-label={theme === 'dark' ? '라이트 테마로 전환' : '다크 테마로 전환'}
                className={cn(
                  'inline-flex h-8.5 items-center gap-1.5 rounded-[9px] border px-2.5 text-[11.5px] font-semibold shadow-[var(--shadow-xs)] transition-colors',
                  theme === 'dark'
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)]/20'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-hover)]'
                )}
              >
                {theme === 'dark' ? (
                  <Sun size={14} className="text-[var(--status-warm)]" />
                ) : (
                  <Moon size={14} className="text-[var(--accent)]" />
                )}
                <span className="hidden sm:inline font-mono text-[10.5px]">
                  {theme === 'dark' ? 'DARK' : 'LIGHT'}
                </span>
              </button>
            </AppTooltip>
          </div>
        </div>
      </header>

      {/* 모바일 슬라이드 검색 드로어 */}
      {isMobile && mobileSearchOpen && (
        <div className="fixed inset-x-0 top-[var(--header-height)] z-[99] flex items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-hud)] px-3.5 py-2.5 backdrop-blur-xl shadow-[var(--shadow-sm)]">
          <div className="flex flex-1 items-center gap-2 h-9 rounded-[9px] border border-[var(--accent)] bg-[var(--bg-surface)] px-3 ring-2 ring-[var(--accent-ring)]">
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
