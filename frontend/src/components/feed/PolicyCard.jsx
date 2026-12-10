import React, { useState } from 'react';
import { 
  FileText, 
  Paperclip, 
  ExternalLink, 
  Bookmark, 
  Languages, 
  ChevronDown, 
  ChevronUp, 
  Download,
  RotateCw,
  Target,
  FileCheck
} from 'lucide-react';

export default function PolicyCard({
  doc,
  isBookmarked,
  onToggleBookmark,
  onOpenDetail,
  onSearchKeyword,
  onReanalyzePolicy
}) {
  const [showTranslated, setShowTranslated] = useState(false);
  const [expandSummary, setExpandSummary] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);

  const isForeign = doc.lang && doc.lang !== 'ko';

  // 기관별 티커 스타일 클래스 분기
  const getTickerClass = (source) => {
    if (!source) return 'local';
    if (source.includes('교육부')) return 'moe';
    if (source.includes('서울')) return 'seoul';
    if (source.includes('UK') || source.includes('DfE') || source.includes('US') || source.includes('OECD') || source.includes('UNESCO') || source.includes('호주') || source.includes('일본')) {
      return 'global';
    }
    return 'local';
  };

  // 상대 시간 계산
  const getRelativeTime = (dateStr) => {
    if (!dateStr) return '';
    const now = new Date();
    const published = new Date(dateStr);
    const diffSec = Math.floor((now - published) / 1000);

    if (diffSec < 60) return '방금 전';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`;
    if (diffSec < 86400 * 3) return `${Math.floor(diffSec / 86400)}일 전`;

    return published.toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  };

  const currentTitle = isForeign && showTranslated && doc.translated_title
    ? doc.translated_title
    : doc.title;

  const currentContent = isForeign && showTranslated && doc.translated_content
    ? doc.translated_content
    : doc.content;

  const summaryLines = doc.summary_3lines 
    ? doc.summary_3lines.split('\n').filter(line => line.trim() !== '')
    : [];

  const handleReanalyze = async (e) => {
    e.stopPropagation();
    if (isReanalyzing || !onReanalyzePolicy) return;
    setIsReanalyzing(true);
    try {
      await onReanalyzePolicy(doc.id);
      setExpandSummary(true);
    } finally {
      setIsReanalyzing(false);
    }
  };

  return (
    <article className="policy-card">
      {/* 1. 상단 기관 및 메타데이터 행 */}
      <div className="card-ticker-row">
        <div className="ticker-badges-wrap">
          {/* 기관 티커 칩 */}
          <span className={`ticker-badge ${getTickerClass(doc.source_name)}`}>
            {doc.source_name}
          </span>

          {/* 정책 중요도 배지 (상 / 중 / 일반) */}
          {doc.impact_level === 'HIGH' ? (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              padding: '2px 7px',
              borderRadius: '4px',
              fontSize: '11px',
              fontWeight: 700,
              backgroundColor: '#fee2e2',
              color: '#b91c1c',
              border: '1px solid #fecaca'
            }}>
              <span>중요도: 상 (중점과제)</span>
            </span>
          ) : doc.impact_level === 'LOW' ? (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '2px 7px',
              borderRadius: '4px',
              fontSize: '11px',
              fontWeight: 500,
              backgroundColor: 'var(--save-bg-subtle)',
              color: 'var(--save-text-muted)',
              border: '1px solid var(--save-border)'
            }}>
              <span>중요도: 일반</span>
            </span>
          ) : (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '2px 7px',
              borderRadius: '4px',
              fontSize: '11px',
              fontWeight: 600,
              backgroundColor: 'var(--save-primary-blue-soft)',
              color: 'var(--save-primary-blue)',
              border: '1px solid rgba(29, 78, 216, 0.2)'
            }}>
              <span>중요도: 중 (일반과제)</span>
            </span>
          )}

          {/* 학교급 배지 */}
          {doc.school_level && doc.school_level !== '전체' && (
            <span className="ticker-meta-pill">
              {doc.school_level}
            </span>
          )}

          {/* 부서 메타 */}
          {doc.department && (
            <span className="ticker-meta-pill">
              {doc.department}
            </span>
          )}

          {/* 카테고리 태그 */}
          {doc.category && (
            <span className="ticker-meta-pill">
              {doc.category}
            </span>
          )}

          {/* 핵심 수혜 타깃 태그 */}
          {doc.target_audience && doc.target_audience !== '전체' && (
            <span className="ticker-meta-pill" style={{ color: 'var(--save-text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
              <Target size={10} />
              <span>{doc.target_audience}</span>
            </span>
          )}
        </div>

        {/* 우측 시각 & 북마크 액션 */}
        <div className="card-time-actions">
          <span>{getRelativeTime(doc.published_at)}</span>
          <button
            className={`btn-bookmark ${isBookmarked ? 'bookmarked' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleBookmark(doc);
            }}
            title={isBookmarked ? '스크랩 취소' : '관심 정책 스크랩'}
            aria-label="북마크 토글"
          >
            <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>

      {/* 2. 정책 제목 (SaveTicker Headlines) */}
      <h3 className="card-title-link" onClick={() => onOpenDetail(doc)}>
        <span>{currentTitle}</span>
        <ExternalLink size={14} className="title-ext-icon" />
      </h3>

      {/* 3. 주요 정책 요약 (4대 핵심 항목) */}
      {summaryLines.length > 0 && (
        <div className="card-ai-summary-box">
          <div 
            className="ai-summary-header"
            onClick={() => setExpandSummary(!expandSummary)}
          >
            <div className="ai-summary-label">
              <FileCheck size={13} style={{ color: 'var(--save-primary-blue)' }} />
              <span>
                주요 정책 요약 {expandSummary ? `(전체 ${summaryLines.length}개 항목)` : `(${summaryLines[0].substring(0, 36)}...)`}
              </span>
            </div>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {/* 요약 재분석 버튼 */}
              <button
                type="button"
                className="btn-report-util"
                onClick={handleReanalyze}
                disabled={isReanalyzing}
                title="최신 분석 모델로 요약 재분석"
                style={{ height: '22px', padding: '0 6px', fontSize: '11px', border: 'none', background: 'transparent' }}
              >
                <RotateCw size={11} className={isReanalyzing ? 'icon-spin' : ''} />
                <span>{isReanalyzing ? '분석 중...' : '요약 재분석'}</span>
              </button>

              <button className="ai-summary-toggle">
                {expandSummary ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>
          </div>

          {expandSummary && (
            <div className="ai-summary-lines" style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '4px' }}>
              {summaryLines.map((line, idx) => {
                const clean = line.trim();
                let badgeColor = 'var(--save-primary-blue)';
                if (clean.includes('추진 배경')) badgeColor = '#4338ca';
                else if (clean.includes('주요 내용') || clean.includes('핵심 지원')) badgeColor = '#047857';
                else if (clean.includes('시행 일정')) badgeColor = '#b45309';
                else if (clean.includes('기대 효과') || clean.includes('파급 효과')) badgeColor = '#b91c1c';

                return (
                  <p key={idx} className="ai-summary-line" style={{ lineHeight: 1.5, margin: 0 }}>
                    <strong style={{ color: badgeColor, marginRight: '4px' }}>
                      {clean.match(/^\[.*?\]|^\d+\.\s*\[.*?\]/) ? clean.match(/^\[.*?\]|^\d+\.\s*\[.*?\]/)[0] : '•'}
                    </strong>
                    <span>
                      {clean.replace(/^\[.*?\]\s*|^\d+\.\s*\[.*?\]\s*|^[-*•\d.]\s*/, '')}
                    </span>
                  </p>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. 본문 미리보기 */}
      <p className="card-content-preview">
        {currentContent}
      </p>

      {/* 5. 공식 첨부파일 칩 (교육부 HWPX/PDF) */}
      {doc.attachment_url && (
        <div>
          <a
            href={doc.attachment_url}
            target="_blank"
            rel="noopener noreferrer"
            className="card-attach-pill"
            title="공식 첨부파일 직접 다운로드"
            onClick={(e) => e.stopPropagation()}
          >
            <Paperclip size={12} />
            <span>공문 첨부: {doc.attachment_name || '보도자료 원문 파일'}</span>
            <Download size={11} style={{ marginLeft: '2px' }} />
          </a>
        </div>
      )}

      {/* 6. 푸터: 키워드 해시태그 & 번역 스위치 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px', flexWrap: 'wrap', gap: '8px' }}>
        {/* 키워드 태그 */}
        <div className="card-keywords-wrap">
          {doc.keywords && doc.keywords.split(',').map((kw, idx) => {
            const cleanKw = kw.trim().replace(/^#/, '');
            if (!cleanKw) return null;
            return (
              <span
                key={idx}
                className="card-keyword-chip"
                onClick={() => onSearchKeyword(cleanKw)}
                title={`'${cleanKw}' 키워드 검색`}
              >
                #{cleanKw}
              </span>
            );
          })}
        </div>

        {/* 해외 문서 번역 토글 */}
        {isForeign && (
          <button
            className={`btn-lang-toggle ${showTranslated ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowTranslated(!showTranslated);
            }}
          >
            <Languages size={12} />
            <span>{showTranslated ? '원문(EN) 보기' : '국문 번역본'}</span>
          </button>
        )}
      </div>
    </article>
  );
}
