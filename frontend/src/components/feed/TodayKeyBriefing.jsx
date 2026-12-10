import React, { useState } from 'react';
import { Megaphone, ChevronDown, ChevronUp, Clock } from 'lucide-react';

export default function TodayKeyBriefing({ topPolicies = [], onSelectPolicy }) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (!topPolicies || topPolicies.length === 0) return null;

  return (
    <section className="briefing-banner" aria-label="당일 주요 정책 브리핑">
      <div className="briefing-header">
        <div className="briefing-title-wrap">
          <Megaphone size={17} style={{ color: 'var(--save-primary-blue)' }} />
          <h2 className="briefing-title">당일 주요 정책 브리핑</h2>
          <span className="briefing-count-badge" style={{ backgroundColor: 'var(--save-primary-blue-soft)', color: 'var(--save-primary-blue)', border: '1px solid rgba(29, 78, 216, 0.2)' }}>
            주요 {topPolicies.length}건
          </span>
        </div>

        <button 
          className="briefing-toggle-btn"
          onClick={() => setIsExpanded(!isExpanded)}
          title={isExpanded ? "접기" : "펼치기"}
          aria-label={isExpanded ? "브리핑 접기" : "브리핑 펼치기"}
        >
          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {isExpanded && (
        <div className="briefing-items-grid">
          {topPolicies.slice(0, 4).map((doc) => {
            const timeStr = new Date(doc.published_at).toLocaleTimeString('ko-KR', {
              hour: '2-digit',
              minute: '2-digit'
            });

            return (
              <div 
                key={doc.id} 
                className="briefing-card"
                onClick={() => onSelectPolicy(doc)}
                title="상세 정책 열람"
              >
                <div className="briefing-card-meta">
                  <span className="briefing-source">
                    {doc.source_name}
                  </span>
                  <span className="briefing-time" style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <Clock size={11} />
                    {timeStr}
                  </span>
                </div>
                <div className="briefing-card-title">
                  {doc.title}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
