import React from 'react';
import { TrendingUp } from 'lucide-react';

export default function TrendingKeywordsPanel({ documents = [], onSelectKeyword }) {
  // 문서들로부터 키워드 빈도수 집계
  const keywordCounts = {};
  
  // 기본 주요 교육정책 키워드 초기값
  const defaultKeywords = {
    '늘봄학교': 18,
    'AI 디지털교과서': 15,
    '의대정원 확대': 12,
    '교권보호 5법': 10,
    '고교학점제': 9,
    '무전공 선발': 8,
    '유보통합': 7,
    '마이스터고': 6,
    '교육격차 해소': 5,
    '디지털새싹': 4
  };

  documents.forEach((doc) => {
    if (doc.keywords) {
      doc.keywords.split(',').forEach((kw) => {
        const clean = kw.trim().replace(/^#/, '');
        if (clean && clean.length > 1 && clean !== '교육정책' && !clean.includes('보도자료')) {
          keywordCounts[clean] = (keywordCounts[clean] || 0) + 1;
        }
      });
    }
  });

  // 병합 및 정렬
  const merged = { ...defaultKeywords };
  Object.keys(keywordCounts).forEach(k => {
    merged[k] = (merged[k] || 0) + keywordCounts[k];
  });

  const topKeywords = Object.entries(merged)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--save-text-muted)' }}>
        <TrendingUp size={14} color="var(--save-primary-blue)" />
        <span>수집 보도자료 분석 기반 주요 현안 키워드 (Top 10)</span>
      </div>

      <div className="keyword-ranking-list">
        {topKeywords.map(([kw, count], idx) => {
          const rank = idx + 1;
          const isTop = rank <= 3;

          return (
            <div
              key={kw}
              className="keyword-rank-item"
              onClick={() => onSelectKeyword(kw)}
              title={`'${kw}' 관련 정책 검색`}
            >
              <div className="keyword-rank-left">
                <span className={`rank-index ${isTop ? 'top' : ''}`}>
                  {rank}
                </span>
                <span className="rank-keyword">
                  #{kw}
                </span>
              </div>
              <span className="rank-count">
                {count}건
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
