import React from 'react';
import { List, Compass, FileText } from 'lucide-react';
import { cn } from '../../lib/cn';

const ITEMS = [
  { id: 'feed', label: '정책 목록', icon: List },
  { id: 'trends', label: '동향', icon: Compass },
  { id: 'reports', label: '보고서', icon: FileText },
];

export default function BottomMobileNav({ activeView, setActiveView }) {
  return (
    <nav
      aria-label="하단 메뉴"
      className={cn(
        'bottom-mobile-nav fixed inset-x-0 bottom-0 z-[110] flex md:hidden items-center justify-around',
        'h-[calc(60px+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] px-2',
        'bg-[var(--bg-glass)] backdrop-blur-xl border-t border-[var(--border-default)]'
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
              'relative flex flex-1 flex-col items-center justify-center gap-1 h-12 rounded-[12px] transition-all duration-180',
              isActive
                ? 'text-[var(--accent)] font-bold bg-[var(--accent-soft)]/80 mx-1.5'
                : 'text-[var(--text-muted)] font-medium mx-1.5'
            )}
          >
            <Icon size={18} strokeWidth={isActive ? 2.25 : 1.8} className="relative z-10" />
            <span className="relative z-10 text-[11px] leading-none">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
