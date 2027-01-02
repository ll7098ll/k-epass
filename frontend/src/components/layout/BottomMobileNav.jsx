import React from 'react';
import { Radar, Activity, Map, FileText, Search } from 'lucide-react';
import { cn } from '../../lib/cn';

const ITEMS = [
  { id: 'command', label: '관제', icon: Radar },
  { id: 'feed', label: '피드', icon: Activity },
  { id: 'intel', label: '공간', icon: Map },
  { id: 'reports', label: '보고', icon: FileText },
];

export default function BottomMobileNav({ activeView, setActiveView, onOpenCommand }) {
  return (
    <nav
      aria-label="모바일 관제 독"
      className={cn(
        'bottom-mobile-nav fixed inset-x-3 bottom-3 z-[110] flex md:hidden items-center justify-around',
        'h-[54px] rounded-[16px] px-1.5',
        'hud-panel bg-[var(--bg-glass-strong)] border-[var(--border-strong)] shadow-[var(--shadow-md)]'
      )}
    >
      {ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveView(item.id)}
            aria-label={item.label}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative flex flex-1 flex-col items-center justify-center gap-0.5 h-10 rounded-[11px] transition-colors',
              isActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-bold'
                : 'text-[var(--text-muted)] font-medium'
            )}
          >
            <Icon size={17} strokeWidth={isActive ? 2.2 : 1.75} />
            <span className="text-[10px] leading-none">{item.label}</span>
          </button>
        );
      })}
      {onOpenCommand && (
        <button
          type="button"
          onClick={onOpenCommand}
          aria-label="빠른 명령 열기"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] ml-1"
        >
          <Search size={16} />
        </button>
      )}
    </nav>
  );
}
