import React from 'react';
import { 
  FileText, 
  TrendingUp, 
  MapPin, 
  Bookmark, 
  ChevronRight, 
  Copy, 
  Check, 
  Download, 
  Calendar 
} from 'lucide-react';
import TrendingKeywordsPanel from './TrendingKeywordsPanel';
import RegionalPulsePanel from './RegionalPulsePanel';

export default function SidebarWidgets({
  selectedReport,
  onGenerateReport,
  isGenerating,
  onOpenReportModal,
  documents,
  onSelectKeyword,
  stats,
  onSelectRegion,
  currentRegion,
  bookmarks,
  onOpenScrapsView
}) {
  const [copied, setCopied] = React.useState(false);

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

  // 리포트 첫 단락 추출
  const getReportExcerpt = (content) => {
    if (!content) return '';
    const clean = content
      .split('\n')
      .filter(l => l.trim() && !l.startsWith('#'))
      .slice(0, 3)
      .join(' ')
      .replace(/\*\*/g, '');
    return clean.length > 140 ? clean.substring(0, 140) + '...' : clean;
  };

  const REPORT_THEMES = ["전체 종합", "디지털·AI 교육", "교육 복지·늘봄", "교육활동·교권 보호", "대입·고교학점제"];
  const [reportTheme, setReportTheme] = React.useState("전체 종합");

  return (
    <aside className="sidebar-widgets-column" aria-label="사이드바 정책 정보 패널">
      {/* 1. 정책 동향 종합 보고서 요약 위젯 */}
      <div className="sidebar-widget-card">
        <div className="widget-card-header">
          <div className="widget-card-title">
            <FileText size={16} color="var(--save-primary-blue)" />
            <span>정책 동향 분석 보고서</span>
          </div>
          {selectedReport && (
            <button 
              className="widget-card-action"
              onClick={() => onOpenReportModal(selectedReport)}
              title="보고서 전문 보기"
            >
              <span>전문보기</span>
              <ChevronRight size={13} />
            </button>
          )}
        </div>

        {/* 테마 선택 및 신규 생성 툴바 */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
          <select
            value={reportTheme}
            onChange={(e) => setReportTheme(e.target.value)}
            style={{
              flex: 1,
              height: '28px',
              fontSize: '11.5px',
              borderRadius: '6px',
              border: '1px solid var(--save-border)',
              backgroundColor: 'var(--save-bg-card)',
              color: 'var(--save-text-primary)',
              padding: '0 6px'
            }}
          >
            {REPORT_THEMES.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          <button
            className="btn-gnb-action report"
            onClick={() => onGenerateReport(reportTheme)}
            disabled={isGenerating}
            style={{ fontSize: '11px', height: '28px', padding: '0 10px' }}
            title="선택한 테마로 신규 종합 분석 보고서 생성"
          >
            <FileText size={11} className={isGenerating ? 'icon-spin' : ''} />
            <span>{isGenerating ? '작성 중' : '생성'}</span>
          </button>
        </div>

        {selectedReport ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '11px', color: 'var(--save-text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Calendar size={11} />
              <span>발간일: {selectedReport.report_date}</span>
            </div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--save-text-primary)', lineHeight: 1.35 }}>
              {selectedReport.title}
            </div>
            <p style={{ fontSize: '12px', color: 'var(--save-text-secondary)', lineHeight: 1.5, margin: '2px 0' }}>
              {getReportExcerpt(selectedReport.content)}
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
              <button 
                className="btn-report-util" 
                onClick={handleCopy}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                {copied ? <Check size={12} color="var(--save-semantic-green)" /> : <Copy size={12} />}
                <span>{copied ? '복사됨' : '복사'}</span>
              </button>
              <button 
                className="btn-report-util" 
                onClick={handleDownload}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                <Download size={12} />
                <span>다운로드</span>
              </button>
            </div>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '16px 8px' }}>
            <p style={{ fontSize: '12.5px', color: 'var(--save-text-muted)', marginBottom: '8px' }}>
              작성된 종합 분석 보고서가 없습니다.
            </p>
            <button
              className="btn-gnb-action report"
              onClick={() => onGenerateReport(reportTheme)}
              disabled={isGenerating}
              style={{ margin: '0 auto', fontSize: '11.5px', height: '28px' }}
            >
              <FileText size={12} />
              <span>{isGenerating ? '작성 중...' : '지금 생성하기'}</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. 주요 정책 보관함 바로가기 */}
      {bookmarks.length > 0 && (
        <div className="sidebar-widget-card" style={{ padding: '12px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}>
              <Bookmark size={15} color="var(--save-primary-blue)" fill="currentColor" />
              <span>주요 정책 보관함</span>
              <span className="gnb-tab-badge" style={{ backgroundColor: 'var(--save-primary-blue)' }}>
                {bookmarks.length}
              </span>
            </div>
            <button className="widget-card-action" onClick={onOpenScrapsView}>
              <span>모아보기</span>
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}

      {/* 3. 주요 정책 현안 키워드 위젯 */}
      <div className="sidebar-widget-card">
        <div className="widget-card-header">
          <div className="widget-card-title">
            <TrendingUp size={16} color="var(--save-primary-blue)" />
            <span>주요 정책 현안 키워드</span>
          </div>
        </div>
        <TrendingKeywordsPanel
          documents={documents}
          onSelectKeyword={onSelectKeyword}
        />
      </div>

      {/* 4. 전국 16개 시도 & 해외 레이더 위젯 */}
      <div className="sidebar-widget-card">
        <div className="widget-card-header">
          <div className="widget-card-title">
            <MapPin size={16} color="var(--save-semantic-green)" />
            <span>전국 16개 시도 교육청 현황</span>
          </div>
        </div>
        <RegionalPulsePanel
          stats={stats}
          onSelectRegion={onSelectRegion}
          currentRegion={currentRegion}
        />
      </div>
    </aside>
  );
}
