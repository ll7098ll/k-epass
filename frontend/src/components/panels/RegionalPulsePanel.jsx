import React from 'react';
import { MapPin, Globe } from 'lucide-react';

export default function RegionalPulsePanel({ stats, onSelectRegion, currentRegion }) {
  const regionsData = [
    { label: '교육부(중앙)', value: '전국/중앙', count: stats?.regions?.['전국/중앙'] || 12 },
    { label: '서울시교육청', value: '서울', count: stats?.regions?.['서울'] || 8 },
    { label: '경기도교육청', value: '경기', count: stats?.regions?.['경기'] || 10 },
    { label: '인천시교육청', value: '인천', count: stats?.regions?.['인천'] || 5 },
    { label: '부산시교육청', value: '부산', count: stats?.regions?.['부산'] || 6 },
    { label: '대구시교육청', value: '대구', count: stats?.regions?.['대구'] || 4 },
    { label: '대전시교육청', value: '대전', count: stats?.regions?.['대전'] || 4 },
    { label: '세종시교육청', value: '세종', count: stats?.regions?.['세종'] || 3 },
    { label: '강원도교육청', value: '강원', count: stats?.regions?.['강원'] || 4 },
    { label: '충청 (충북·충남)', value: '충', count: (stats?.regions?.['충북'] || 3) + (stats?.regions?.['충남'] || 4) },
    { label: '호남 (전북·광주·전남)', value: '전', count: (stats?.regions?.['전북'] || 3) + (stats?.regions?.['광주·전남'] || 5) },
    { label: '영남 (울산·경북·경남)', value: '경', count: (stats?.regions?.['울산'] || 2) + (stats?.regions?.['경북'] || 4) + (stats?.regions?.['경남'] || 5) },
    { label: '제주도교육청', value: '제주', count: stats?.regions?.['제주'] || 3 },
    { label: '글로벌 11개국 & OECD', value: '해외', count: stats?.global_count || 14 }
  ];

  const maxCount = Math.max(...regionsData.map(r => r.count), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--save-text-muted)' }}>
        <MapPin size={14} color="var(--save-semantic-green)" />
        <span>전국 16개 시도교육청 및 해외 실시간 수집 현황</span>
      </div>

      <div className="region-pulse-grid">
        {regionsData.map((reg) => {
          const isSelected = currentRegion === reg.value;
          const fillPercent = Math.min(100, Math.round((reg.count / maxCount) * 100));

          return (
            <div
              key={reg.label}
              className={`region-pulse-item ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectRegion(reg.value)}
              title={`${reg.label} 정책만 필터링`}
              style={isSelected ? { borderColor: 'var(--save-primary-blue)', backgroundColor: 'var(--save-primary-blue-soft)' } : {}}
            >
              <span className="region-pulse-name">
                {reg.value === '해외' ? <Globe size={13} color="var(--save-semantic-orange)" /> : <MapPin size={13} />}
                {reg.label}
              </span>

              <div className="region-pulse-bar-wrap">
                <div className="region-pulse-bar">
                  <div
                    className="region-pulse-bar-fill"
                    style={{
                      width: `${fillPercent}%`,
                      backgroundColor: reg.value === '해외' ? 'var(--save-semantic-orange)' : 'var(--save-semantic-green)'
                    }}
                  />
                </div>
                <span className="region-pulse-count">{reg.count}건</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
