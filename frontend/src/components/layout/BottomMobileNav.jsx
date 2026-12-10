import React from 'react';
import { 
  Layers, 
  Megaphone, 
  FileText, 
  Building2, 
  Bookmark 
} from 'lucide-react';

export default function BottomMobileNav({ activeView, setActiveView, scrapCount = 0 }) {
  const items = [
    { id: 'feed', label: '전체 정책', icon: Layers },
    { id: 'briefing', label: '주요 브리핑', icon: Megaphone },
    { id: 'reports', label: '동향 보고서', icon: FileText },
    { id: 'radar', label: '기관별 현황', icon: Building2 },
    { id: 'scraps', label: '보관함', icon: Bookmark, badge: scrapCount },
  ];

  return (
    <nav className="bottom-mobile-nav" aria-label="모바일 하단 탭 내비게이션">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeView === item.id;
        return (
          <button
            key={item.id}
            className={`mobile-nav-item ${isActive ? 'active' : ''}`}
            onClick={() => setActiveView(item.id)}
            aria-label={item.label}
          >
            <div style={{ position: 'relative' }}>
              <Icon size={19} />
              {item.badge > 0 && (
                <span 
                  style={{ 
                    position: 'absolute', 
                    top: '-4px', 
                    right: '-8px', 
                    minWidth: '14px', 
                    height: '14px', 
                    backgroundColor: 'var(--save-primary-blue)', 
                    color: '#fff', 
                    borderRadius: '50%', 
                    fontSize: '9px', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center',
                    fontWeight: 700 
                  }}
                >
                  {item.badge}
                </span>
              )}
            </div>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
