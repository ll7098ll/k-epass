import React, { useState } from 'react';
import { Copy, Check, Download, FileText, Calendar, Printer } from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';

export default function AIReportViewer({
  reports = [],
  selectedReport,
  setSelectedReport,
  onGenerateReport,
  isGenerating
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!selectedReport) return;
    navigator.clipboard.writeText(selectedReport.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!selectedReport) return;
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* 상단 컨트롤 바 */}
      {reports.length > 0 ? (
        <div className="report-panel-actions">
          <select
            className="report-date-selector"
            value={selectedReport?.id || ''}
            onChange={(e) => {
              const found = reports.find(r => r.id === Number(e.target.value));
              if (found) setSelectedReport(found);
            }}
          >
            {reports.map((rep) => (
              <option key={rep.id} value={rep.id}>
                {rep.report_date} - {rep.title}
              </option>
            ))}
          </select>

          <button className="btn-report-util" onClick={handlePrint} title="A4 정형 보고서 인쇄 / PDF 저장">
            <Printer size={13} />
            <span>인쇄 / PDF</span>
          </button>

          <button className="btn-report-util" onClick={handleCopy} title="클립보드에 복사">
            {copied ? <Check size={13} color="var(--save-semantic-green)" /> : <Copy size={13} />}
            <span>{copied ? '복사 완료' : '보고서 복사'}</span>
          </button>

          <button className="btn-report-util" onClick={handleDownload} title="Markdown 파일 다운로드">
            <Download size={13} />
            <span>.md 다운로드</span>
          </button>
        </div>
      ) : (
        <div style={{ textAlign: 'center', padding: '24px 12px' }}>
          <FileText size={36} color="var(--save-primary-blue)" style={{ margin: '0 auto 8px', opacity: 0.7 }} />
          <p style={{ fontSize: '13px', color: 'var(--save-text-muted)', marginBottom: '12px' }}>
            생성된 정책 동향 분석 보고서가 없습니다. 최신 정책 데이터를 종합하여 보고서를 생성하십시오.
          </p>
          <button
            className="btn-gnb-action report"
            onClick={onGenerateReport}
            disabled={isGenerating}
            style={{ margin: '0 auto' }}
          >
            <FileText size={13} />
            <span>{isGenerating ? '보고서 작성 중...' : '동향 보고서 생성'}</span>
          </button>
        </div>
      )}

      {/* 리포트 본문 렌더링 */}
      {selectedReport && (
        <div className="report-print-target" style={{ 
          backgroundColor: 'var(--save-bg-card)', 
          padding: '20px 22px', 
          borderRadius: '10px', 
          border: '1px solid var(--save-border)' 
        }}>
          {/* 인쇄 전용 공문서 머리말 */}
          <div className="print-official-header" style={{ display: 'none' }}>
            <div className="gov-title">교육정책 분석평가 지원시스템 (K-EPASS)</div>
            <div className="gov-sub">
              문서 구분: 정책 현안 및 동향 종합 분석 보고서 | 작성일자: {selectedReport.report_date} | 발행처: K-EPASS 정책분석센터
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11.5px', color: 'var(--save-text-muted)', marginBottom: '12px' }}>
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
            <Calendar size={12} />
            <span>보고 일자: {selectedReport.report_date}</span>
          </div>
          <MarkdownViewer content={selectedReport.content} />
        </div>
      )}
    </div>
  );
}
