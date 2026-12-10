import React from 'react';
import { 
  X, 
  ExternalLink, 
  Download, 
  Calendar, 
  FileCheck, 
  Paperclip, 
  Bookmark,
  Share2,
  Printer
} from 'lucide-react';

export default function PolicyDetailModal({ 
  policy, 
  onClose, 
  isBookmarked, 
  onToggleBookmark 
}) {
  if (!policy) return null;

  const isAiAnalyzed = policy.analysis_source === 'llm';

  const handleCopyLink = () => {
    navigator.clipboard.writeText(policy.url);
    alert('공식 원문 URL이 클립보드에 복사되었습니다.');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {/* 모달 헤더 */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="ticker-badge moe">
              {policy.source_name}
            </span>
            {policy.region && (
              <span className="ticker-meta-pill">{policy.region}</span>
            )}
            {policy.school_level && policy.school_level !== '전체' && (
              <span className="ticker-meta-pill">{policy.school_level}</span>
            )}
            <span
              className="ticker-meta-pill"
              style={{
                backgroundColor: isAiAnalyzed ? '#eef2ff' : 'var(--save-bg-subtle)',
                color: isAiAnalyzed ? '#4338ca' : 'var(--save-text-muted)',
                border: isAiAnalyzed ? '1px solid #c7d2fe' : '1px dashed var(--save-border)',
                fontWeight: 600
              }}
            >
              {isAiAnalyzed ? 'AI 분석' : '규칙 분류 (AI 미분석)'}
            </span>
            {policy.is_sample && (
              <span
                className="ticker-meta-pill"
                style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', fontWeight: 700 }}
              >
                시연 샘플
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              className="btn-report-util"
              onClick={handlePrint}
              title="공문서 인쇄 / PDF 저장"
              style={{ height: '30px', padding: '0 8px', fontSize: '11.5px' }}
            >
              <Printer size={13} />
              <span>인쇄</span>
            </button>

            <button
              className={`btn-bookmark ${isBookmarked ? 'bookmarked' : ''}`}
              onClick={() => onToggleBookmark(policy)}
              title={isBookmarked ? '보관 해제' : '주요 정책 보관'}
            >
              <Bookmark size={18} fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>
            <button className="drawer-close-btn" onClick={onClose} title="닫기">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* 모달 본문 */}
        <div className="modal-body">
          {/* 발행일시 및 부서 */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', color: 'var(--save-text-muted)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Calendar size={13} />
              {new Date(policy.published_at).toLocaleString('ko-KR', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
              })}
            </span>
            {policy.department && (
              <span>담당 부서: <strong>{policy.department}</strong></span>
            )}
          </div>

          {/* 메인 제목 */}
          <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--save-text-primary)', lineHeight: 1.4 }}>
            {policy.translated_title || policy.title}
          </h2>

          {/* 영문 원문 제목 또는 미번역 안내 (해외 정책인 경우) */}
          {policy.lang !== 'ko' && policy.translated_title && (
            <div style={{ fontSize: '13px', color: 'var(--save-text-muted)', fontStyle: 'italic' }}>
              [Original Title] {policy.title}
            </div>
          )}
          {policy.lang !== 'ko' && !policy.translated_content && (
            <div style={{ fontSize: '12px', color: 'var(--save-text-muted)' }}>
              ※ AI 번역이 수행되지 않아 원문 그대로 표시됩니다.
            </div>
          )}

          {/* 주요 정책 요약 박스 */}
          {policy.summary_3lines && (
            <div className="card-ai-summary-box" style={{ padding: '12px 14px' }}>
              <div className="ai-summary-label" style={{ marginBottom: '8px' }}>
                <FileCheck size={14} style={{ color: isAiAnalyzed ? 'var(--save-primary-blue)' : 'var(--save-text-muted)' }} />
                <span style={{ fontSize: '12px' }}>
                  {isAiAnalyzed ? 'AI 심층 요약 (4대 항목)' : '원문 발췌 (AI 미분석)'}
                </span>
              </div>
              <div className="ai-summary-lines">
                {policy.summary_3lines.split('\n').filter(l => l.trim()).map((line, idx) => (
                  <p key={idx} className="ai-summary-line" style={{ fontSize: '12.5px' }}>
                    {line.replace(/^[-*•\d.]\s*/, '')}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* 전문 내용 */}
          <div style={{ fontSize: '14px', lineHeight: 1.7, color: 'var(--save-text-secondary)', whiteSpace: 'pre-wrap' }}>
            {policy.translated_content || policy.content}
          </div>

          {/* 공문 첨부파일 */}
          {policy.attachment_url && (
            <div style={{ marginTop: '10px' }}>
              <a
                href={policy.attachment_url}
                target="_blank"
                rel="noopener noreferrer"
                className="card-attach-pill"
                style={{ padding: '8px 14px', fontSize: '13px' }}
              >
                <Paperclip size={14} />
                <span>공문 파일 다운로드: {policy.attachment_name || '보도자료 원문.hwpx'}</span>
                <Download size={13} style={{ marginLeft: '4px' }} />
              </a>
            </div>
          )}

          {/* 키워드 태그 */}
          {policy.keywords && (
            <div className="card-keywords-wrap" style={{ marginTop: '12px' }}>
              {policy.keywords.split(',').map((kw, idx) => (
                <span key={idx} className="card-keyword-chip">
                  #{kw.trim().replace(/^#/, '')}
                </span>
              ))}
            </div>
          )}

          {/* 공공 신뢰성 면책 고지 */}
          <div style={{
            marginTop: '18px',
            padding: '10px 12px',
            backgroundColor: 'var(--save-bg-subtle)',
            borderRadius: '6px',
            border: '1px solid var(--save-border)',
            fontSize: '11.5px',
            color: 'var(--save-text-muted)',
            lineHeight: 1.5
          }}>
            ※ 본 시스템의 요약 정보는 수집된 각 교육청 및 교육부 공식 보도자료를 기반으로 기계 추출된 참고 자료이며, 법적 효력을 갖는 공식 유권해석은 발행 기관의 원문 공문서를 기준으로 합니다.
          </div>
        </div>

        {/* 모달 푸터 */}
        <div className="modal-footer">
          <button className="btn-report-util" onClick={handleCopyLink}>
            <Share2 size={13} />
            <span>원문 링크 복사</span>
          </button>
          <a
            href={policy.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-gnb-action report"
            style={{ textDecoration: 'none' }}
          >
            <span>공식 원문 페이지 열기</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>
    </div>
  );
}
