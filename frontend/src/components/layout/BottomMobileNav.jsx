import React from 'react';
import { Radar, List, Network, FileText } from 'lucide-react';
import { cn } from '../../lib/cn';

const ITEMS = [
  { id: 'ops', label: '상황실', icon: Radar },
  { id: 'feed', label: '피드', icon: List },
  { id: 'trends', label: '분석실', icon: Network },
  { id: 'reports', label: '보고서', icon: FileText },
];

export default function BottomMobileNav({ activeView, setActiveView }) {
  return (
    <nav
      aria-label="하단 메뉴"
      className={cn(
        'bottom-mobile-nav fixed inset-x-0 bottom-0 z-[110] flex md:hidden items-center justify-around',
        'h-[calc(60px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] px-1.5',
        'bg-[var(--bg-hud)] backdrop-blur-xl border-t border-[var(--border-default)]'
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
              'relative flex flex-1 flex-col items-center justify-center gap-1 h-12 rounded-[10px] transition-all duration-150 mx-1',
              isActive
                ? 'text-[var(--accent)] font-bold bg-[var(--accent-soft)] border border-[var(--accent-border)]'
                : 'text-[var(--text-muted)] font-medium border border-transparent'
            )}
          >
            <Icon size={17} strokeWidth={isActive ? 2.25 : 1.8} />
            <span className="text-[10.5px] leading-none">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
