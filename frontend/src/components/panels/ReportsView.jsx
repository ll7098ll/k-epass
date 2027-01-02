import React, { useState, useMemo } from 'react';
import {
  FileText,
  Copy,
  Check,
  Download,
  Printer,
  Sparkles,
  BookMarked,
  Calendar,
  FolderKanban,
  ListTree,
  FileType2,
  MapPin,
  Trash2,
  Edit3,
  Save,
  Bookmark,
} from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';
import { BrandMark } from '../brand/BrandLogo';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect, SearchableSelect } from '../ui/Select';
import { AppAlertDialog } from '../ui/Dialog';
import { REPORT_THEMES, DOC_TYPE_OPTIONS, POLICY_REGIONS } from '../../constants/categories';
import { API_BASE, IS_STATIC_MODE } from '../../api/client';
import { cn } from '../../lib/cn';

const PERIOD_OPTIONS = [
  { value: '', label: '전체' },
  { value: '7', label: '7일' },
  { value: '30', label: '30일' },
  { value: '90', label: '90일' },
];

function extractTocHeadings(markdown) {
  if (!markdown) return [];
  const headings = [];
  let h2Count = 0;
  markdown.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('## ')) {
      headings.push({
        id: `report-sec-${h2Count}`,
        text: trimmed.slice(3).replace(/\*\*/g, '').trim(),
      });
      h2Count += 1;
    }
  });
  return headings;
}

export default function ReportsView({
  reports = [],
  selectedReport,
  setSelectedReport,
  onGenerateReport,
  onGenerateBookmarkReport,
  onUpdateReport,
  onDeleteReport,
  bookmarksCount = 0,
  isGenerating = false,
  activeOpsFilters = null,
}) {
  const [theme, setTheme] = useState('전체 종합');
  const [daysAgo, setDaysAgo] = useState('');
  const [docType, setDocType] = useState('전체');
  const [region, setRegion] = useState('전체');
  const [copied, setCopied] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editingReportId, setEditingReportId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [paperPreview, setPaperPreview] = useState(false);

  const syncFromOpsFilters = () => {
    if (!activeOpsFilters) return;
    setTheme(
      activeOpsFilters.category && activeOpsFilters.category !== '전체'
        ? activeOpsFilters.category
        : '전체 종합'
    );
    setDocType(activeOpsFilters.docType || '전체');
    setRegion(
      activeOpsFilters.region &&
        (activeOpsFilters.region.startsWith('해외') ||
          activeOpsFilters.region.startsWith('국제기구'))
        ? '해외'
        : activeOpsFilters.region || '전체'
    );
    setDaysAgo(activeOpsFilters.daysAgo ? String(activeOpsFilters.daysAgo) : '');
  };

  const isEditing = Boolean(selectedReport && editingReportId === selectedReport.id);

  const startEdit = () => {
    if (!selectedReport) return;
    setEditTitle(selectedReport.title || '');
    setEditContent(selectedReport.content || '');
    setEditingReportId(selectedReport.id);
  };

  const handleSaveEdit = async () => {
    if (!selectedReport || !onUpdateReport) return;
    setSavingEdit(true);
    try {
      const ok = await onUpdateReport(selectedReport.id, {
        title: editTitle.trim() || selectedReport.title,
        content: editContent,
      });
      if (ok) setEditingReportId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleOfficialExport = (format) => {
    if (!selectedReport) return;
    if (IS_STATIC_MODE) {
      handleDownload();
      return;
    }
    const url = `${API_BASE}/api/reports/${selectedReport.id}/export?format=${format}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const tocHeadings = useMemo(
    () => extractTocHeadings(selectedReport?.content),
    [selectedReport]
  );

  const handleCopy = () => {
    if (!selectedReport) return;
    navigator.clipboard.writeText(selectedReport.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!selectedReport) return;
    const blob = new Blob([selectedReport.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedReport.title}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const scrollToHeading = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="reports-layout grid grid-cols-1 gap-5 lg:grid-cols-[292px_minmax(0,1fr)] items-start">
      {/* 좌측 사이드바: 보고서 생성 & 아카이브 */}
      <aside className="reports-sidebar flex flex-col gap-3.5 lg:sticky lg:top-[calc(var(--header-height)+20px)]">
        {/* 보고서 생성 카드 */}
        <div className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 shadow-[var(--shadow-xs)] [box-shadow:var(--surface-highlight),var(--shadow-xs)] flex flex-col gap-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles size={14} />
            </span>
            <div>
              <h2 className="text-[14px] font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-tight">
                공문서 동향 보고서 생성
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">사실 기반 6대 챕터(Ⅰ~Ⅵ) 자동 편찬</p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="report-theme-select"
              className="text-[11.5px] font-bold text-[var(--text-secondary)]"
            >
              주제 분야
            </label>
            <AppSelect
              id="report-theme-select"
              value={theme}
              onValueChange={setTheme}
              options={REPORT_THEMES}
              ariaLabel="보고서 주제 선택"
              icon={FolderKanban}
              fullWidth
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">문서 유형</span>
              <AppSelect
                value={docType}
                onValueChange={setDocType}
                options={DOC_TYPE_OPTIONS}
                ariaLabel="보고서 문서 유형"
                icon={FileType2}
                fullWidth
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">대상 지역</span>
              <SearchableSelect
                value={region}
                onValueChange={setRegion}
                options={POLICY_REGIONS}
                ariaLabel="보고서 대상 지역"
                searchPlaceholder="시도·해외..."
                icon={MapPin}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[11.5px] font-bold text-[var(--text-secondary)]">분석 기간</span>
            <div
              role="group"
              aria-label="보고서 분석 기간"
              className="grid grid-cols-4 gap-0.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
            >
              {PERIOD_OPTIONS.map((p) => {
                const active = daysAgo === p.value;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setDaysAgo(p.value)}
                    className={cn(
                      'h-7.5 rounded-[7px] text-[12px] font-medium transition-all',
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-xs)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {activeOpsFilters &&
            (activeOpsFilters.category !== '전체' ||
              activeOpsFilters.docType !== '전체' ||
              activeOpsFilters.region !== '전체' ||
              activeOpsFilters.daysAgo) && (
              <Button
                variant="secondary"
                size="xs"
                className="w-full"
                onClick={syncFromOpsFilters}
              >
                <Sparkles size={12} className="text-[var(--accent)]" />
                <span>상황실 현재 필터 불러오기</span>
              </Button>
            )}

          <Button
            variant="primary"
            size="md"
            className="w-full"
            disabled={isGenerating}
            onClick={() => onGenerateReport(theme, daysAgo ? Number(daysAgo) : null, docType, region)}
          >
            <FileText size={14} className={isGenerating ? 'icon-spin' : undefined} />
            <span>{isGenerating ? '보고서 편찬 중...' : '새 동향 보고서 만들기'}</span>
          </Button>

          {bookmarksCount > 0 && onGenerateBookmarkReport && (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              disabled={isGenerating}
              onClick={onGenerateBookmarkReport}
            >
              <Bookmark size={13} />
              <span>저장한 자료 {bookmarksCount}건으로 맞춤 편찬</span>
            </Button>
          )}
        </div>

        {/* 이전 보고서 보관함 */}
        <div className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)] flex flex-col gap-1 max-h-[480px] overflow-y-auto">
          <div className="flex items-center justify-between px-2 pt-1 pb-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
              <BookMarked size={13} className="text-[var(--accent)]" />
              <span>보고서 아카이브</span>
            </span>
            <Badge variant="neutral" size="xs" className="tabular-nums">
              {reports.length}건
            </Badge>
          </div>

          {reports.length === 0 ? (
            <div className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">
              작성된 보고서가 없습니다.
            </div>
          ) : (
            reports.map((rep) => {
              const isSelected = selectedReport && selectedReport.id === rep.id;
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => setSelectedReport(rep)}
                  className={cn(
                    'group relative flex w-full flex-col gap-1 rounded-[10px] border px-3 py-2.5 text-left transition-all',
                    isSelected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                      : 'border-transparent hover:bg-[var(--bg-hover)]'
                  )}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-[var(--accent)]"
                    />
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                    <Calendar size={10.5} />
                    {rep.report_date}
                  </span>
                  <span
                    className={cn(
                      'line-clamp-2 text-[12.5px] leading-snug',
                      isSelected
                        ? 'font-bold text-[var(--accent)]'
                        : 'font-medium text-[var(--text-primary)]'
                    )}
                  >
                    {rep.title}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* 우측: 에디토리얼 공문서 열람 시트 */}
      <section
        aria-label="보고서 본문"
        data-theme={paperPreview ? 'light' : undefined}
        className={cn(
          'report-sheet rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-6 sm:px-9 sm:py-8 shadow-[var(--shadow-sm)]',
          paperPreview && 'bg-white text-[#141923]'
        )}
      >
        {selectedReport ? (
          <>
            {/* A4 인쇄 전용 공식 공문서 헤더 (통일된 단색 BrandMark 포함) */}
            <div className="print-official-header" style={{ display: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <BrandMark size={26} variant="mono" />
                <div>
                  <div className="gov-title">K-EPASS · 교육정책 분석평가 지원시스템</div>
                  <div className="gov-sub">
                    교육정책 동향 분석 보고서 | 작성일: {selectedReport.report_date}
                  </div>
                </div>
              </div>
            </div>

            {/* 화면용 상단 툴바 */}
            <div className="report-canvas-toolbar flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-default)] pb-5 mb-5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                  <Badge variant="accent" size="xs">공문서 동향 보고서</Badge>
                  <span>작성일 {selectedReport.report_date}</span>
                </div>
                <h1 className="mt-2 text-[19px] sm:text-[21px] font-extrabold leading-snug tracking-[-0.025em] text-[var(--text-primary)] text-balance-ko">
                  {selectedReport.title}
                </h1>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Button
                  variant={paperPreview ? 'active' : 'secondary'}
                  size="sm"
                  onClick={() => setPaperPreview((v) => !v)}
                  title="A4 공문서 백지 미리보기 전환"
                >
                  <FileText size={13} />
                  <span>{paperPreview ? '용지 ON' : '용지 보기'}</span>
                </Button>
                {onUpdateReport && !isEditing && (
                  <Button variant="secondary" size="sm" onClick={startEdit}>
                    <Edit3 size={13} />
                    <span>편집</span>
                  </Button>
                )}
                {isEditing && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => setEditingReportId(null)}>
                      취소
                    </Button>
                    <Button variant="primary" size="sm" onClick={handleSaveEdit} disabled={savingEdit}>
                      <Save size={13} />
                      <span>{savingEdit ? '저장 중...' : '저장'}</span>
                    </Button>
                  </>
                )}
                <Button variant="secondary" size="sm" onClick={handleCopy}>
                  {copied ? (
                    <Check size={13} className="text-[var(--status-ok)]" />
                  ) : (
                    <Copy size={13} />
                  )}
                  <span>{copied ? '복사됨' : '복사'}</span>
                </Button>
                {!IS_STATIC_MODE && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleOfficialExport('hwpx')}
                      title="아래아한글 공문서(.hwpx)로 내보내기"
                    >
                      <Download size={13} />
                      <span>HWPX</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleOfficialExport('docx')}
                      title="MS Word(.docx)로 내보내기"
                    >
                      <Download size={13} />
                      <span>DOCX</span>
                    </Button>
                  </>
                )}
                <Button variant="secondary" size="sm" onClick={handleDownload}>
                  <Download size={13} />
                  <span>.md</span>
                </Button>
                <Button variant="primary" size="sm" onClick={() => window.print()}>
                  <Printer size={13} />
                  <span>A4 인쇄</span>
                </Button>
                {onDeleteReport && (
                  <Button
                    variant="ghost"
                    size="iconSm"
                    onClick={() => setDeleteTarget(selectedReport)}
                    aria-label="보고서 삭제"
                    title="이 보고서 삭제"
                    className="text-[var(--text-muted)] hover:text-[var(--status-alert)]"
                  >
                    <Trash2 size={14} />
                  </Button>
                )}
              </div>
            </div>

            {/* 챕터 빠른 이동 TOC 필 바 (인쇄 시 자동 숨김) */}
            {tocHeadings.length > 0 && (
              <div className="report-toc-bar mb-6 flex flex-wrap items-center gap-1.5 rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text-muted)] mr-1">
                  <ListTree size={12} />
                  <span>목차</span>
                </span>
                {tocHeadings.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => scrollToHeading(h.id)}
                    className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  >
                    {h.text}
                  </button>
                ))}
              </div>
            )}

            {isEditing ? (
              <div className="flex flex-col gap-3">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-10 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 text-[14px] font-bold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  rows={22}
                  className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 font-mono text-[13px] leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            ) : (
              <MarkdownViewer content={selectedReport.content} />
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
              <FileText size={22} />
            </div>
            <p className="text-[15px] font-bold text-[var(--text-primary)]">
              작성된 보고서가 없습니다
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              왼쪽에서 주제 분야와 분석 기간을 선택해 첫 공문서 보고서를 만들어 보세요.
            </p>
          </div>
        )}
      </section>

      <AppAlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="선택한 보고서를 삭제하시겠습니까?"
        description={
          deleteTarget
            ? `'${deleteTarget.title}' 보고서가 아카이브에서 영구 삭제됩니다.`
            : ''
        }
        confirmLabel="삭제"
        cancelLabel="취소"
        danger
        onConfirm={() => {
          if (deleteTarget && onDeleteReport) {
            onDeleteReport(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
