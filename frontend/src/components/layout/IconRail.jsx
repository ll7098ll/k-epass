import React from 'react';
import { m } from 'motion/react';
import {
  Radar,
  Activity,
  Map,
  FileText,
  Bot,
  Radio,
} from 'lucide-react';
import { AppTooltip } from '../ui/Tooltip';
import { cn } from '../../lib/cn';

const PRIMARY_VIEWS = [
  { id: 'command', label: '상황실 관제', code: 'CMD', icon: Radar, shortcut: '1' },
  { id: 'feed', label: '실시간 정책 피드', code: 'FEED', icon: Activity, shortcut: '2' },
  { id: 'intel', label: '공간·비교 인텔리전스', code: 'MAP', icon: Map, shortcut: '3' },
  { id: 'reports', label: '공문서 브리핑', code: 'DOC', icon: FileText, shortcut: '4' },
];

/**
 * 좌측 56px 슬림 아이콘 레일 (Option A Tactical Minimal HUD)
 * - 텍스트 없이 정제된 아이콘 + 슬라이딩 layoutId 포커스 인디케이터 + 호버 툴팁
 */
export default function IconRail({
  activeView,
  setActiveView,
  isCollecting = false,
  onOpenCollect,
  onOpenAi,
  aiActive = false,
}) {
  return (
    <aside
      aria-label="주요 관제 모듈"
      className="hud-rail hidden md:flex w-[var(--rail-width)] shrink-0 flex-col items-center justify-between border-r border-[var(--border-default)] bg-[var(--bg-void)]/95 py-3 select-none z-[80]"
    >
      {/* 상단 4대 관제 모듈 아이콘 */}
      <nav className="flex flex-col items-center gap-1.5" aria-label="주 화면 전환">
        {PRIMARY_VIEWS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <AppTooltip key={item.id} content={item.label} shortcut={item.shortcut} side="right">
              <button
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'relative flex h-10 w-10 items-center justify-center rounded-[10px] transition-colors',
                  isActive
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                )}
              >
                {isActive && (
                  <>
                    <m.span
                      layoutId="hud-rail-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-soft)] shadow-[var(--accent-glow)]"
                    />
                    <m.span
                      layoutId="hud-rail-bar"
                      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                      className="absolute -left-[8px] h-5 w-[2.5px] rounded-r-full bg-[var(--accent)]"
                    />
                  </>
                )}
                <Icon size={18} strokeWidth={isActive ? 2.1 : 1.75} className="relative z-10" />
              </button>
            </AppTooltip>
          );
        })}
      </nav>

      {/* 하단 시스템 코어 액션 (AI · 42채널 수집) */}
      <div className="flex flex-col items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
        {onOpenAi && (
          <AppTooltip content="정책 AI 코어 & MCP 터미널" side="right">
            <button
              type="button"
              onClick={onOpenAi}
              aria-label="정책 AI 어시스턴트 열기"
              className={cn(
                'relative flex h-10 w-10 items-center justify-center rounded-[10px] transition-colors',
                'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)]'
              )}
            >
              <Bot size={18} strokeWidth={1.8} />
              {aiActive && (
                <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />
              )}
            </button>
          </AppTooltip>
        )}

        {onOpenCollect && (
          <AppTooltip content="42개 채널 수집 제어 센터" side="right">
            <button
              type="button"
              onClick={onOpenCollect}
              aria-label="자료 수집 제어 센터 열기"
              className={cn(
                'relative flex h-10 w-10 items-center justify-center rounded-[10px] transition-colors',
                isCollecting
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              <Radio size={17} className={isCollecting ? 'hud-breathe' : undefined} />
              <span
                className={cn(
                  'absolute top-2 right-2 h-1.5 w-1.5 rounded-full',
                  isCollecting ? 'bg-[var(--accent)] hud-breathe' : 'bg-[var(--signal)]'
                )}
              />
            </button>
          </AppTooltip>
        )}
      </div>
    </aside>
  );
}
