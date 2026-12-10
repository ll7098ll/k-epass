import React, { useState } from 'react';
import { X, Copy, Check, Download, Calendar, FileText, Printer } from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';

export default function AIReportModal({
  isOpen,
  onClose,
  reports = [],
  selectedReport,
  setSelectedReport
}) {
  const [copied, setCopied] = useState(false);

  if (!isOpen || !selectedReport) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(selectedReport.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([selectedReport.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedReport.title}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1000 }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '840px', maxHeight: '90vh', width: '92%' }}>
        {/* 모달 헤더 */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={18} color="var(--save-primary-blue)" />
            <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--save-text-primary)' }}>
              교육정책 동향 및 이슈 종합 분석 보고서
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              className="btn-report-util"
              onClick={handlePrint}
              title="A4 정형 보고서 인쇄 / PDF 저장"
              style={{ height: '30px', padding: '0 8px', fontSize: '11.5px' }}
            >
              <Printer size={13} />
              <span>인쇄 / PDF</span>
            </button>
            <button className="drawer-close-btn" onClick={onClose} title="닫기">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* 모달 본문 */}
        <div className="modal-body" style={{ padding: '20px 24px', overflowY: 'auto' }}>
          {/* 인쇄 전용 공문서 머리말 */}
          <div className="print-official-header" style={{ display: 'none' }}>
            <div className="gov-title">교육정책 분석평가 지원시스템 (K-EPASS)</div>
            <div className="gov-sub">
              문서 구분: 정책 현안 및 동향 종합 분석 보고서 | 작성일자: {selectedReport.report_date} | 발행처: K-EPASS 정책분석센터
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            {/* 발간 이력 선택 셀렉트 */}
            {reports.length > 1 && (
              <select
                className="filter-select"
                value={selectedReport.id}
                onChange={(e) => {
                  const found = reports.find(r => r.id === Number(e.target.value));
                  if (found) setSelectedReport(found);
                }}
                style={{ height: '32px', fontSize: '12.5px' }}
              >
                {reports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.report_date} - {r.title}
                  </option>
                ))}
              </select>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--save-text-muted)' }}>
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: 600,
                  backgroundColor: selectedReport.report_source === 'llm' ? '#eef2ff' : '#fef3c7',
                  color: selectedReport.report_source === 'llm' ? '#4338ca' : '#92400e',
                  border: selectedReport.report_source === 'llm' ? '1px solid #c7d2fe' : '1px solid #fcd34d'
                }}
              >
                {selectedReport.report_source === 'llm' ? 'AI 종합 분석' : '기초 집계 (AI 미연결)'}
              </span>
              <Calendar size={13} />
              <span>보고 일자: {selectedReport.report_date}</span>
            </div>
          </div>

          {/* 마크다운 고화질 전문 렌더러 */}
          <div style={{ backgroundColor: 'var(--save-bg-card)', padding: '18px 22px', borderRadius: '10px', border: '1px solid var(--save-border)' }}>
            <MarkdownViewer content={selectedReport.content} />
          </div>
        </div>

        {/* 모달 푸터 액션 */}
        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 20px' }}>
          <div style={{ fontSize: '11.5px', color: 'var(--save-text-muted)' }}>
            K-EPASS 정책분석센터 정형 보고서 서식
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn-report-util" onClick={handleCopy} title="클립보드에 복사">
              {copied ? <Check size={13} color="var(--save-semantic-green)" /> : <Copy size={13} />}
              <span>{copied ? '복사 완료' : '보고서 복사'}</span>
            </button>
            <button className="btn-report-util" onClick={handleDownload} title="Markdown 파일 다운로드">
              <Download size={13} />
              <span>.md 다운로드</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
