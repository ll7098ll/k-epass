import React, { useState, useMemo } from 'react';
import { Popover } from '@base-ui/react/popover';
import {
  FileText,
  Copy,
  Check,
  Download,
  Printer,
  Plus,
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
  FileSpreadsheet,
  FileCode2,
  Eye,
  X,
  Search,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Columns2,
  GitCompareArrows,
  GraduationCap,
  Flame,
  Cpu,
  Sparkles,
} from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';
import { BrandMark } from '../brand/BrandLogo';
import OrbitalRing from '../hud/OrbitalRing';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect, SearchableSelect } from '../ui/Select';
import { AppAlertDialog } from '../ui/Dialog';
import { AppCheckbox } from '../ui/Controls';
import { AppTooltip } from '../ui/Tooltip';
import {
  REPORT_THEMES,
  DOC_TYPE_OPTIONS,
  POLICY_REGIONS,
  SCHOOL_LEVEL_OPTIONS,
  IMPACT_LEVEL_OPTIONS,
  REPORT_TEMPLATE_OPTIONS,
  REPORT_SECTION_OPTIONS,
} from '../../constants/categories';
import { API_BASE, IS_STATIC_MODE } from '../../api/client';
import {
  downloadBlobFile,
  exportReportToHtmlBlob,
  exportReportToHwpxBlob,
} from '../../lib/reportExporter';
import { cn } from '../../lib/cn';

const PERIOD_OPTIONS = [
  { value: '', label: 'ALL' },
  { value: '7', label: '7D' },
  { value: '30', label: '30D' },
  { value: '90', label: '90D' },
  { value: 'custom', label: '직접' },
];

const TEMPLATE_SHORT_MAP = Object.fromEntries(
  REPORT_TEMPLATE_OPTIONS.map((t) => [t.id, t.shortLabel])
);

function parseReportMeta(report) {
  if (!report) return null;
  if (report.meta && typeof report.meta === 'object' && Object.keys(report.meta).length > 0) {
    return report.meta;
  }
  if (report.meta_json) {
    try {
      const parsed = JSON.parse(report.meta_json);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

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

function HorizontalBarSvgChart({ title, items = [], labelKey = 'name', color = 'var(--accent)' }) {
  if (!items || items.length === 0) return null;
  const shown = items.slice(0, 6);
  const maxVal = Math.max(...shown.map((d) => Number(d.count || 0)), 1);
  const rowH = 25;
  const padTop = 6;
  const svgH = padTop + shown.length * rowH + 4;

  return (
    <div className="rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 p-3">
      <div className="mb-2 hud-mono-label text-[var(--text-muted)]">{title}</div>
      <svg
        viewBox={`0 0 360 ${svgH}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={title}
      >
        {shown.map((item, idx) => {
          const y = padTop + idx * rowH;
          const val = Number(item.count || 0);
          const barW = Math.max(4, Math.round((val / maxVal) * 168));
          const rawLabel = String(item[labelKey] || '-');
          const shortLabel = rawLabel.length > 13 ? `${rawLabel.slice(0, 12)}…` : rawLabel;
          return (
            <g key={`${rawLabel}-${idx}`} transform={`translate(0, ${y})`}>
              <text
                x="0"
                y="13"
                fontSize="11"
                fontWeight="600"
                fill="currentColor"
                className="text-[var(--text-secondary)]"
              >
                {shortLabel}
              </text>
              <rect
                x="118"
                y="3"
                width="168"
                height="12"
                rx="4"
                fill="var(--bg-subtle)"
              />
              <rect
                x="118"
                y="3"
                width={barW}
                height="12"
                rx="4"
                fill={color}
                opacity={Math.max(0.42, 1 - idx * 0.1)}
              />
              <text
                x="294"
                y="13"
                fontSize="10.5"
                fontWeight="700"
                fill="currentColor"
                className="text-[var(--text-primary)] tabular-nums"
              >
                {val}건{item.share != null ? ` (${item.share}%)` : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Page 4: 공문서 브리핑 스튜디오 (Option A Tactical Minimal HUD × v3.5 Report Studio)
 * - 좌측 272px 아카이브 레일(검색 · 2건 비교 모드) + '+ 새 브리핑' Synthesis Popover(5종 템플릿 · 11섹션 · 로컬 AI)
 * - 우측 2-Surface 브리핑 뷰어 (5-아이콘 슬림 툴바: TOC · 분할 편집 · A4 백지 · 통합 내보내기[결재란/HWPX/DOCX/HTML/MD/복사/인쇄] · 삭제)
 * - Visual Digest (4 KPI + 2 SVG 차트) + 클릭 가능한 [#ID] 근거 인용 칩 + A4 공식 인쇄 100% 지원
 */
export default function ReportsView({
  reports = [],
  selectedReport,
  setSelectedReport,
  onGenerateReport,
  onGenerateBookmarkReport,
  onUpdateReport,
  onDeleteReport,
  bookmarksCount = 0,
  bookmarks = [],
  collections = [],
  aiConfig = null,
  onOpenPolicyById,
  isGenerating = false,
  activeOpsFilters = null,
}) {
  // v3.5 편찬 파라미터 (Synthesis Popover 내부 수납)
  const [template, setTemplate] = useState('executive');
  const [theme, setTheme] = useState('전체 종합');
  const [keyword, setKeyword] = useState('');
  const [daysAgo, setDaysAgo] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [docType, setDocType] = useState('전체');
  const [region, setRegion] = useState('전체');
  const [schoolLevel, setSchoolLevel] = useState('전체');
  const [impactLevel, setImpactLevel] = useState('전체');
  const [collectionId, setCollectionId] = useState('all');
  const [selectedSections, setSelectedSections] = useState(
    () => REPORT_TEMPLATE_OPTIONS[0].defaultSections
  );
  const [showSectionPicker, setShowSectionPicker] = useState(false);
  const [useLocalAi, setUseLocalAi] = useState(false);

  // HUD 팝오버 & 뷰 모드
  const [synthOpen, setSynthOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [paperPreview, setPaperPreview] = useState(false);
  const [approvalBox, setApprovalBox] = useState(false);

  // 아카이브 검색 & 2건 비교
  const [archiveSearch, setArchiveSearch] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [compareReportId, setCompareReportId] = useState(null);

  // 인라인 편집 & 분할 미리보기
  const [copied, setCopied] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editingReportId, setEditingReportId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [splitPreview, setSplitPreview] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const isEditing = Boolean(selectedReport && editingReportId === selectedReport.id);
  const localAiAvailable = Boolean(
    !IS_STATIC_MODE &&
      aiConfig?.enabled &&
      !aiConfig?.zero_ai_strict_mode &&
      aiConfig?.provider &&
      aiConfig.provider !== 'none'
  );

  const activeTemplateObj = useMemo(
    () => REPORT_TEMPLATE_OPTIONS.find((t) => t.id === template) || REPORT_TEMPLATE_OPTIONS[0],
    [template]
  );

  const handleSelectTemplate = (tplId) => {
    setTemplate(tplId);
    const tpl = REPORT_TEMPLATE_OPTIONS.find((t) => t.id === tplId);
    if (tpl) setSelectedSections(tpl.defaultSections);
  };

  const toggleSection = (secId) => {
    setSelectedSections((prev) => {
      if (prev.includes(secId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== secId);
      }
      return [...prev, secId];
    });
  };

  const hasActiveOpsFilters = Boolean(
    activeOpsFilters &&
      (activeOpsFilters.category !== '전체' ||
        activeOpsFilters.docType !== '전체' ||
        activeOpsFilters.region !== '전체' ||
        (activeOpsFilters.schoolLevel && activeOpsFilters.schoolLevel !== '전체') ||
        (activeOpsFilters.impactLevel && activeOpsFilters.impactLevel !== '전체') ||
        Boolean(activeOpsFilters.keyword?.trim()) ||
        activeOpsFilters.daysAgo)
  );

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
    setSchoolLevel(activeOpsFilters.schoolLevel || '전체');
    setImpactLevel(activeOpsFilters.impactLevel || '전체');
    setKeyword(activeOpsFilters.keyword ? String(activeOpsFilters.keyword).trim() : '');
    setDaysAgo(activeOpsFilters.daysAgo ? String(activeOpsFilters.daysAgo) : '');
  };

  const filteredReports = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        (r.title || '').toLowerCase().includes(q) ||
        (r.report_date || '').toLowerCase().includes(q) ||
        (TEMPLATE_SHORT_MAP[r.template_type] || '').toLowerCase().includes(q)
    );
  }, [reports, archiveSearch]);

  const selectedMeta = useMemo(() => parseReportMeta(selectedReport), [selectedReport]);

  const compareReport = useMemo(
    () =>
      compareMode && compareReportId
        ? reports.find((r) => r.id === compareReportId) || null
        : null,
    [compareMode, compareReportId, reports]
  );
  const compareMeta = useMemo(() => parseReportMeta(compareReport), [compareReport]);

  const compareDiff = useMemo(() => {
    if (!selectedMeta || !compareMeta) return null;
    const curKws = new Set((selectedMeta.top_keywords || []).map((k) => k.label));
    const prevKws = new Set((compareMeta.top_keywords || []).map((k) => k.label));
    return {
      docsDelta: Number(selectedMeta.total_docs || 0) - Number(compareMeta.total_docs || 0),
      highDelta:
        Number(selectedMeta.high_impact_count || 0) - Number(compareMeta.high_impact_count || 0),
      fullDelta: Number(selectedMeta.fulltext_count || 0) - Number(compareMeta.fulltext_count || 0),
      addedKeywords: [...curKws].filter((k) => !prevKws.has(k)).slice(0, 5),
      droppedKeywords: [...prevKws].filter((k) => !curKws.has(k)).slice(0, 5),
    };
  }, [selectedMeta, compareMeta]);

  const collectionOptions = useMemo(() => {
    const base = [{ value: 'all', label: `전체 보관함 (${bookmarksCount}건)` }];
    collections.forEach((c) => {
      base.push({ value: String(c.id), label: `${c.name} (${c.count ?? 0}건)` });
    });
    return base;
  }, [collections, bookmarksCount]);

  const handleGenerateClick = () => {
    if (!onGenerateReport) return;
    setSynthOpen(false);
    onGenerateReport({
      theme,
      template,
      keyword: keyword.trim() || null,
      daysAgo: daysAgo && daysAgo !== 'custom' ? Number(daysAgo) : null,
      dateFrom: daysAgo === 'custom' && dateFrom ? dateFrom : null,
      dateTo: daysAgo === 'custom' && dateTo ? dateTo : null,
      docType,
      region,
      schoolLevel,
      impactLevel,
      collectionId:
        template === 'workspace_review' && collectionId !== 'all' ? Number(collectionId) : null,
      sections: selectedSections,
      useLocalAi: localAiAvailable && useLocalAi,
    });
  };

  const startEdit = () => {
    if (!selectedReport) return;
    setEditTitle(selectedReport.title || '');
    setEditContent(selectedReport.content || '');
    setEditingReportId(selectedReport.id);
  };

  const insertBookmarkCitation = (doc) => {
    if (!doc) return;
    const title = doc.translated_title || doc.title || '';
    const link = doc.canonical_url || doc.url || '';
    const snippet = `\n- **[${doc.source_name || '기관'} · ${doc.region || ''}]** ${title} \`[#${doc.id}]\`${link ? ` — [원문](${link})` : ''}`;
    setEditContent((prev) => `${prev}${snippet}`);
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

  const handleDownloadMd = () => {
    setExportOpen(false);
    if (!selectedReport) return;
    const blob = new Blob([selectedReport.content], { type: 'text/markdown;charset=utf-8' });
    downloadBlobFile(blob, `${selectedReport.title}.md`);
  };

  const handleOfficialExport = (format) => {
    setExportOpen(false);
    if (!selectedReport) return;
    const safeName = (selectedReport.title || `report_${selectedReport.id}`).replace(
      /[/\\:*?"<>|]/g,
      '_'
    );
    if (IS_STATIC_MODE) {
      if (format === 'hwpx') {
        const blob = exportReportToHwpxBlob(selectedReport, { approvalBox });
        downloadBlobFile(blob, `${safeName}.hwpx`);
        return;
      }
      if (format === 'html') {
        const blob = exportReportToHtmlBlob(selectedReport, { approvalBox });
        downloadBlobFile(blob, `${safeName}.html`);
        return;
      }
      handleDownloadMd();
      return;
    }
    const qs = new URLSearchParams({ format });
    if (approvalBox) qs.set('approval_box', 'true');
    const url = `${API_BASE}/api/reports/${selectedReport.id}/export?${qs.toString()}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const tocHeadings = useMemo(
    () => extractTocHeadings(isEditing ? editContent : selectedReport?.content),
    [selectedReport, isEditing, editContent]
  );

  const handleCopy = () => {
    if (!selectedReport) return;
    navigator.clipboard.writeText(selectedReport.content);
    setCopied(true);
    setExportOpen(false);
    setTimeout(() => setCopied(false), 2000);
  };

  const scrollToHeading = (id) => {
    setTocOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="reports-layout flex h-full w-full flex-col lg:flex-row overflow-hidden bg-[var(--bg-canvas)]">
      {/* 좌측 272px 슬림 아카이브 & 생성 레일 */}
      <aside className="reports-sidebar flex w-full lg:w-[276px] shrink-0 flex-col border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-void)]/75">
        {/* 상단 헤더 + 비교 토글 + '+ 새 브리핑' 팝오버 트리거 */}
        <div className="flex items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] px-3 py-2.5">
          <span className="inline-flex items-center gap-1.5 hud-mono-label text-[var(--accent)]">
            <BookMarked size={12.5} />
            <span>ARCHIVE · {reports.length}</span>
          </span>

          <div className="flex items-center gap-1">
            {reports.length >= 2 && (
              <AppTooltip content={compareMode ? '비교 모드 해제' : '2건 보고서 비교'}>
                <button
                  type="button"
                  onClick={() => {
                    setCompareMode((v) => {
                      const next = !v;
                      if (!next) setCompareReportId(null);
                      else if (selectedReport) {
                        const other = reports.find((r) => r.id !== selectedReport.id);
                        if (other) setCompareReportId(other.id);
                      }
                      return next;
                    });
                  }}
                  aria-label="보고서 비교 전환"
                  className={cn(
                    'inline-flex h-7 w-7 items-center justify-center rounded-[7px] border transition-colors cursor-pointer',
                    compareMode
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <GitCompareArrows size={13} />
                </button>
              </AppTooltip>
            )}

            <Popover.Root open={synthOpen} onOpenChange={setSynthOpen}>
              <Popover.Trigger
                disabled={isGenerating}
                className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--accent)] px-2.5 text-[11.5px] font-semibold text-[var(--text-inverse)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
              >
                <Plus size={12.5} />
                <span>새 브리핑</span>
              </Popover.Trigger>

              <Popover.Portal>
                <Popover.Positioner sideOffset={8} align="start" className="z-[1400]">
                  <Popover.Popup className="ui-popup-scale hud-panel w-[min(94vw,380px)] max-h-[82dvh] overflow-y-auto rounded-[13px] bg-[var(--bg-glass-strong)] border-[var(--border-strong)] p-3.5 shadow-[var(--shadow-lg)] outline-none flex flex-col gap-3">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="hud-mono-label text-[var(--accent)]">
                        BRIEFING SYNTHESIS · v3.5
                      </span>
                      <button
                        type="button"
                        onClick={() => setSynthOpen(false)}
                        aria-label="닫기"
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X size={13} />
                      </button>
                    </div>

                    {/* 5종 템플릿 선택 */}
                    <div className="flex flex-col gap-1.5">
                      <span className="hud-mono-label text-[var(--text-muted)]">TEMPLATE</span>
                      <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="보고서 템플릿 선택">
                        {REPORT_TEMPLATE_OPTIONS.map((tpl, idx) => {
                          const active = template === tpl.id;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => handleSelectTemplate(tpl.id)}
                              className={cn(
                                'rounded-[8px] border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors',
                                idx === REPORT_TEMPLATE_OPTIONS.length - 1 && 'col-span-2',
                                active
                                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              )}
                            >
                              {tpl.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                        {activeTemplateObj.description}
                      </p>
                    </div>

                    {/* 보관함 템플릿 전용 컬렉션 선택 */}
                    {template === 'workspace_review' && collections.length > 0 && (
                      <div className="flex flex-col gap-1">
                        <span className="hud-mono-label text-[var(--text-muted)]">COLLECTION</span>
                        <AppSelect
                          value={collectionId}
                          onValueChange={setCollectionId}
                          options={collectionOptions}
                          ariaLabel="대상 보관함 폴더"
                          icon={Bookmark}
                          fullWidth
                        />
                      </div>
                    )}

                    {/* 일반 템플릿 필터 범위 */}
                    {template !== 'workspace_review' && (
                      <>
                        {hasActiveOpsFilters && (
                          <Button
                            variant="secondary"
                            size="xs"
                            className="w-full"
                            onClick={syncFromOpsFilters}
                          >
                            <Sparkles size={11.5} className="text-[var(--accent)]" />
                            <span>상황실 현재 필터 동기화</span>
                          </Button>
                        )}

                        <div className="flex flex-col gap-1">
                          <span className="hud-mono-label text-[var(--text-muted)]">DOMAIN</span>
                          <AppSelect
                            value={theme}
                            onValueChange={setTheme}
                            options={REPORT_THEMES}
                            ariaLabel="보고서 주제 선택"
                            icon={FolderKanban}
                            fullWidth
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="hud-mono-label text-[var(--text-muted)]">KEYWORD (OPTIONAL)</span>
                          <div className="relative">
                            <Search
                              size={12}
                              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                            />
                            <input
                              id="report-synth-keyword"
                              name="report_keyword"
                              type="text"
                              value={keyword}
                              onChange={(e) => setKeyword(e.target.value)}
                              placeholder="늘봄학교, 유보통합, AI 디지털교과서..."
                              className="h-8 w-full rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] pl-7 pr-2.5 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <span className="hud-mono-label text-[var(--text-muted)]">TYPE</span>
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
                            <span className="hud-mono-label text-[var(--text-muted)]">REGION</span>
                            <SearchableSelect
                              value={region}
                              onValueChange={setRegion}
                              options={POLICY_REGIONS}
                              ariaLabel="보고서 대상 지역"
                              searchPlaceholder="시도·해외..."
                              icon={MapPin}
                              className="w-full"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <span className="hud-mono-label text-[var(--text-muted)]">LEVEL</span>
                            <AppSelect
                              value={schoolLevel}
                              onValueChange={setSchoolLevel}
                              options={SCHOOL_LEVEL_OPTIONS}
                              ariaLabel="보고서 학교급"
                              icon={GraduationCap}
                              fullWidth
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="hud-mono-label text-[var(--text-muted)]">IMPACT</span>
                            <AppSelect
                              value={impactLevel}
                              onValueChange={setImpactLevel}
                              options={IMPACT_LEVEL_OPTIONS}
                              ariaLabel="보고서 영향도"
                              icon={Flame}
                              fullWidth
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-1">
                          <span className="hud-mono-label text-[var(--text-muted)]">WINDOW</span>
                          <div className="grid grid-cols-5 gap-0.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                            {PERIOD_OPTIONS.map((p) => {
                              const active = daysAgo === p.value;
                              return (
                                <button
                                  key={p.label}
                                  type="button"
                                  onClick={() => setDaysAgo(p.value)}
                                  className={cn(
                                    'h-7 rounded-[6px] font-mono text-[10.5px] font-semibold transition-colors',
                                    active
                                      ? 'bg-[var(--accent)] text-[var(--text-inverse)]'
                                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                  )}
                                >
                                  {p.label}
                                </button>
                              );
                            })}
                          </div>
                          {daysAgo === 'custom' && (
                            <div className="grid grid-cols-2 gap-1.5 pt-1">
                              <input
                                type="date"
                                value={dateFrom}
                                onChange={(e) => setDateFrom(e.target.value)}
                                aria-label="시작일"
                                className="h-7.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-primary)]"
                              />
                              <input
                                type="date"
                                value={dateTo}
                                onChange={(e) => setDateTo(e.target.value)}
                                aria-label="종료일"
                                className="h-7.5 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-primary)]"
                              />
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {/* 11개 섹션 커스터마이즈 (접이식) */}
                    <div className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                      <button
                        type="button"
                        onClick={() => setShowSectionPicker((v) => !v)}
                        className="flex w-full items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <SlidersHorizontal size={11.5} />
                          <span>
                            섹션 선택 ({selectedSections.length}/{REPORT_SECTION_OPTIONS.length})
                          </span>
                        </span>
                        {showSectionPicker ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                      {showSectionPicker && (
                        <div className="border-t border-[var(--border-subtle)] px-2.5 py-2 flex flex-col gap-1.5 max-h-[160px] overflow-y-auto">
                          {REPORT_SECTION_OPTIONS.map((sec) => {
                            const checked = selectedSections.includes(sec.id);
                            return (
                              <label
                                key={sec.id}
                                className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]"
                              >
                                <AppCheckbox
                                  checked={checked}
                                  onCheckedChange={() => toggleSection(sec.id)}
                                  ariaLabel={sec.label}
                                />
                                <span>{sec.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* 로컬 AI 시사점 보강 옵션 */}
                    {localAiAvailable && (
                      <label className="flex items-center justify-between gap-2 rounded-[9px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/55 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--accent)] cursor-pointer">
                        <span className="inline-flex items-center gap-1.5">
                          <Cpu size={12} />
                          <span>로컬 AI 시사점 장 추가</span>
                        </span>
                        <AppCheckbox
                          checked={useLocalAi}
                          onCheckedChange={setUseLocalAi}
                          ariaLabel="로컬 AI 시사점 보강 추가"
                        />
                      </label>
                    )}

                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full"
                      disabled={isGenerating}
                      onClick={handleGenerateClick}
                    >
                      <FileText size={13} />
                      <span>{activeTemplateObj.shortLabel} 보고서 편찬</span>
                    </Button>

                    {bookmarksCount > 0 && onGenerateBookmarkReport && template !== 'workspace_review' && (
                      <Button
                        variant="secondary"
                        size="xs"
                        className="w-full"
                        disabled={isGenerating}
                        onClick={() => {
                          setSynthOpen(false);
                          onGenerateBookmarkReport();
                        }}
                      >
                        <Bookmark size={12} />
                        <span>저장 자료 {bookmarksCount}건 실무 검토 보고서</span>
                      </Button>
                    )}
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </div>

        {/* 아카이브 검색 (4건 이상일 때) */}
        {reports.length > 3 && (
          <div className="border-b border-[var(--border-subtle)] px-2.5 py-1.5">
            <div className="relative">
              <Search
                size={11.5}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                id="report-archive-search"
                name="archive_q"
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="아카이브 검색..."
                aria-label="보고서 아카이브 검색"
                className="h-7 w-full rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-7 pr-2 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        )}

        {/* 아카이브 리스트 */}
        <div className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto p-2 flex-1 no-scrollbar">
          {filteredReports.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[var(--text-muted)] w-full">
              브리핑 없음
            </div>
          ) : (
            filteredReports.map((rep) => {
              const isSelected = selectedReport && selectedReport.id === rep.id;
              const isCompared = compareMode && compareReportId === rep.id;
              const tplShort = TEMPLATE_SHORT_MAP[rep.template_type] || '종합 동향';
              return (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => {
                    if (compareMode && selectedReport && rep.id !== selectedReport.id) {
                      setCompareReportId(rep.id);
                    } else {
                      setSelectedReport(rep);
                    }
                  }}
                  className={cn(
                    'hud-row relative flex shrink-0 lg:shrink w-[216px] lg:w-full flex-col gap-0.5 rounded-[9px] border px-3 py-2 text-left transition-colors',
                    isSelected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                      : isCompared
                        ? 'border-[var(--status-warm)]/60 bg-[var(--status-warm-soft)]/50'
                        : 'border-transparent hover:bg-[var(--bg-hover)]'
                  )}
                >
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-2 left-0 w-[2.5px] rounded-r-full bg-[var(--accent)]"
                    />
                  )}
                  <div className="flex items-center justify-between gap-1 font-mono text-[9.5px] text-[var(--text-muted)] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={9.5} />
                      {rep.report_date}
                    </span>
                    <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.2 font-sans text-[9.5px] font-semibold text-[var(--text-secondary)]">
                      {isCompared ? '비교 기준' : tplShort}
                    </span>
                  </div>
                  <span
                    className={cn(
                      'line-clamp-2 text-[12px] leading-snug',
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

      {/* 우측: 브리핑 열람 · 비주얼 다이제스트 · 분할 편집 · 인쇄 시트 */}
      <section
        aria-label="보고서 본문"
        className="report-sheet relative flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {isGenerating && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[var(--bg-void)]/85 backdrop-blur-md">
            <OrbitalRing size={92} active label="Ⅰ~Ⅵ" sublabel="SYNTH" />
            <div className="hud-mono-label text-[var(--accent)]">
              COMPILING OFFICIAL POLICY BRIEFING...
            </div>
          </div>
        )}

        {selectedReport ? (
          <>
            {/* A4 인쇄 전용 공식 공문서 헤더 + 선택형 결재란 */}
            <div className="print-official-header" style={{ display: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <BrandMark size={26} variant="mono" />
                <div>
                  <div className="gov-title">K-EPASS · 교육정책 분석평가 지원시스템</div>
                  <div className="gov-sub">
                    {TEMPLATE_SHORT_MAP[selectedReport.template_type] || '교육정책 동향 분석 보고서'} | 작성일:{' '}
                    {selectedReport.report_date}
                  </div>
                </div>
              </div>
              {approvalBox && (
                <table style={{ borderCollapse: 'collapse', fontSize: '9pt', width: '190px' }}>
                  <thead>
                    <tr>
                      <th style={{ border: '1px solid #444', padding: '2px 6px' }}>결재</th>
                      <th style={{ border: '1px solid #444', padding: '2px 6px' }}>기안</th>
                      <th style={{ border: '1px solid #444', padding: '2px 6px' }}>검토</th>
                      <th style={{ border: '1px solid #444', padding: '2px 6px' }}>결재</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ border: '1px solid #444', textAlign: 'center', height: '28px' }}>서명</td>
                      <td style={{ border: '1px solid #444' }} />
                      <td style={{ border: '1px solid #444' }} />
                      <td style={{ border: '1px solid #444' }} />
                    </tr>
                  </tbody>
                </table>
              )}
            </div>

            {/* 상단 울트라 슬림 툴바 (버튼 10+개 → 5개 아이콘 통합 컨트롤) */}
            <div className="report-canvas-toolbar flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-void)]/55 px-4 py-2.5 sm:px-6">
              <div className="min-w-0 flex items-center gap-2">
                <Badge variant="accent" size="xs" className="font-mono shrink-0">
                  {selectedReport.report_date}
                </Badge>
                <Badge variant="outline" size="xs" className="hidden sm:inline-flex shrink-0">
                  {TEMPLATE_SHORT_MAP[selectedReport.template_type] || '종합 동향'}
                </Badge>
                {selectedReport.report_source === 'hybrid_llm' && (
                  <Badge variant="signal" size="xs" className="hidden md:inline-flex shrink-0">
                    AI 보강
                  </Badge>
                )}
                <h1 className="truncate text-[14px] sm:text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                  {selectedReport.title}
                </h1>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {/* 1. 목차 팝오버 아이콘 */}
                {tocHeadings.length > 0 && !isEditing && (
                  <Popover.Root open={tocOpen} onOpenChange={setTocOpen}>
                    <AppTooltip content="챕터 목차 빠른 이동">
                      <Popover.Trigger
                        aria-label="목차 열기"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <ListTree size={14} />
                      </Popover.Trigger>
                    </AppTooltip>
                    <Popover.Portal>
                      <Popover.Positioner sideOffset={6} align="end" className="z-[1400]">
                        <Popover.Popup className="ui-popup-scale hud-panel w-[260px] rounded-[11px] bg-[var(--bg-glass-strong)] border-[var(--border-strong)] p-1.5 shadow-[var(--shadow-md)] outline-none flex flex-col gap-0.5">
                          <div className="px-2 py-1 hud-mono-label text-[var(--text-dim)]">CHAPTERS</div>
                          {tocHeadings.map((h) => (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => scrollToHeading(h.id)}
                              className="rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                            >
                              {h.text}
                            </button>
                          ))}
                        </Popover.Popup>
                      </Popover.Positioner>
                    </Popover.Portal>
                  </Popover.Root>
                )}

                {/* 2. 편집 / 분할 미리보기 / 저장 */}
                {onUpdateReport && !isEditing && (
                  <AppTooltip content="보고서 분할 인라인 편집">
                    <Button variant="secondary" size="iconSm" onClick={startEdit} aria-label="편집">
                      <Edit3 size={13.5} />
                    </Button>
                  </AppTooltip>
                )}
                {isEditing && (
                  <>
                    <AppTooltip content={splitPreview ? '편집기만 보기' : '라이브 분할 미리보기'}>
                      <Button
                        variant={splitPreview ? 'active' : 'secondary'}
                        size="iconSm"
                        onClick={() => setSplitPreview((v) => !v)}
                        aria-label="분할 미리보기 전환"
                      >
                        <Columns2 size={13.5} />
                      </Button>
                    </AppTooltip>
                    <Button variant="secondary" size="xs" onClick={() => setEditingReportId(null)}>
                      취소
                    </Button>
                    <Button variant="primary" size="xs" onClick={handleSaveEdit} disabled={savingEdit}>
                      <Save size={12} />
                      <span>{savingEdit ? '저장 중' : '저장'}</span>
                    </Button>
                  </>
                )}

                {/* 3. A4 백지 미리보기 토글 */}
                {!isEditing && (
                  <AppTooltip content={paperPreview ? '다크 HUD 뷰' : 'A4 공문 백지 미리보기'}>
                    <Button
                      variant={paperPreview ? 'active' : 'secondary'}
                      size="iconSm"
                      onClick={() => setPaperPreview((v) => !v)}
                      aria-label="A4 미리보기 전환"
                    >
                      <Eye size={13.5} />
                    </Button>
                  </AppTooltip>
                )}

                {/* 4. 통합 내보내기 메뉴 (결재란 토글 · HWPX · DOCX · HTML · MD · 복사 · A4 인쇄) */}
                {!isEditing && (
                  <Popover.Root open={exportOpen} onOpenChange={setExportOpen}>
                    <Popover.Trigger
                      aria-label="내보내기 및 인쇄"
                      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-2.5 text-[11.5px] font-semibold text-[var(--text-inverse)] hover:bg-[var(--accent-hover)] cursor-pointer"
                    >
                      <Download size={13} />
                      <span className="hidden sm:inline">내보내기</span>
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Positioner sideOffset={6} align="end" className="z-[1400]">
                        <Popover.Popup className="ui-popup-scale hud-panel w-[212px] rounded-[11px] bg-[var(--bg-glass-strong)] border-[var(--border-strong)] p-1.5 shadow-[var(--shadow-md)] outline-none flex flex-col gap-0.5">
                          <label className="flex items-center justify-between rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] cursor-pointer hover:bg-[var(--bg-hover)]">
                            <span>공문 결재란 포함</span>
                            <AppCheckbox
                              checked={approvalBox}
                              onCheckedChange={setApprovalBox}
                              ariaLabel="결재란 포함"
                            />
                          </label>
                          <div className="my-1 border-t border-[var(--border-subtle)]" />
                          <button
                            type="button"
                            onClick={() => handleOfficialExport('hwpx')}
                            className="flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                          >
                            <FileSpreadsheet size={13} />
                            <span>한글 공문서 (.hwpx)</span>
                          </button>
                          {!IS_STATIC_MODE && (
                            <button
                              type="button"
                              onClick={() => handleOfficialExport('docx')}
                              className="flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                            >
                              <FileText size={13} />
                              <span>Word 문서 (.docx)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOfficialExport('html')}
                            className="flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                          >
                            <FileCode2 size={13} />
                            <span>단독 열람 A4 (.html)</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadMd}
                            className="flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                          >
                            <Download size={13} />
                            <span>마크다운 (.md)</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleCopy}
                            className="flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                          >
                            {copied ? (
                              <Check size={13} className="text-[var(--status-ok)]" />
                            ) : (
                              <Copy size={13} />
                            )}
                            <span>{copied ? '복사됨' : '전문 복사'}</span>
                          </button>
                          <div className="my-1 border-t border-[var(--border-subtle)]" />
                          <button
                            type="button"
                            onClick={() => {
                              setExportOpen(false);
                              window.print();
                            }}
                            className="flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-left text-[12px] font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                          >
                            <Printer size={13} />
                            <span>A4 공식 인쇄</span>
                          </button>
                        </Popover.Popup>
                      </Popover.Positioner>
                    </Popover.Portal>
                  </Popover.Root>
                )}

                {/* 5. 삭제 아이콘 */}
                {onDeleteReport && (
                  <AppTooltip content="보고서 삭제">
                    <Button
                      variant="ghost"
                      size="iconSm"
                      onClick={() => setDeleteTarget(selectedReport)}
                      aria-label="보고서 삭제"
                      className="text-[var(--text-muted)] hover:text-[var(--status-alert)]"
                    >
                      <Trash2 size={13.5} />
                    </Button>
                  </AppTooltip>
                )}
              </div>
            </div>

            {/* 2-Surface 고가독성 본문 스크롤 영역 */}
            <div className="flex-1 overflow-y-auto px-4 py-5 pb-20 sm:px-8 sm:py-7 md:pb-10">
              <div
                data-theme={paperPreview ? 'light' : undefined}
                className={cn(
                  'mx-auto rounded-[14px] border p-5 sm:p-8 transition-colors',
                  isEditing && splitPreview ? 'max-w-[1180px]' : 'max-w-[820px]',
                  paperPreview
                    ? 'bg-white text-[var(--text-primary)] border-zinc-300 shadow-lg'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)]/92'
                )}
              >
                {/* v3.5: 2개 보고서 비교 배너 */}
                {compareMode && compareReport && (
                  <div className="report-compare-banner mb-5 rounded-[11px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--accent)]">
                        <GitCompareArrows size={13.5} />
                        <span className="truncate">
                          보고서 비교: 현재 vs {compareReport.title}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCompareMode(false);
                          setCompareReportId(null);
                        }}
                        aria-label="비교 닫기"
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X size={13} />
                      </button>
                    </div>
                    {compareDiff ? (
                      <div className="flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums">
                        <Badge variant="neutral" size="xs" className="font-mono">
                          DOCS {compareDiff.docsDelta >= 0 ? `+${compareDiff.docsDelta}` : compareDiff.docsDelta}
                        </Badge>
                        <Badge variant="accent" size="xs" className="font-mono">
                          HIGH {compareDiff.highDelta >= 0 ? `+${compareDiff.highDelta}` : compareDiff.highDelta}
                        </Badge>
                        <Badge variant="signal" size="xs" className="font-mono">
                          FULL {compareDiff.fullDelta >= 0 ? `+${compareDiff.fullDelta}` : compareDiff.fullDelta}
                        </Badge>
                        {compareDiff.addedKeywords.length > 0 && (
                          <span className="text-[var(--text-secondary)]">
                            <strong className="text-[var(--signal)]">신규:</strong>{' '}
                            {compareDiff.addedKeywords.join(', ')}
                          </span>
                        )}
                        {compareDiff.droppedKeywords.length > 0 && (
                          <span className="text-[var(--text-secondary)]">
                            <strong className="text-[var(--text-muted)]">이탈:</strong>{' '}
                            {compareDiff.droppedKeywords.join(', ')}
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--text-muted)]">
                        신규 편찬 보고서 간 비교 시 문서·키워드 증감이 표시됩니다.
                      </p>
                    )}
                  </div>
                )}

                {/* v3.5: 비주얼 다이제스트 (KPI 4카드 + SVG 막대 차트 2종) */}
                {!isEditing && selectedMeta && selectedMeta.total_docs > 0 && (
                  <div className="report-visual-digest mb-6 flex flex-col gap-3">
                    <div className="report-kpi-grid grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 px-3 py-2">
                        <div className="hud-mono-label text-[var(--text-muted)]">ANALYZED</div>
                        <div className="mt-0.5 flex items-baseline gap-1.5 font-mono tabular-nums">
                          <span className="text-[17px] font-extrabold text-[var(--text-primary)]">
                            {selectedMeta.total_docs}
                          </span>
                          {selectedMeta.prev_delta && (
                            <span
                              className={cn(
                                'text-[10.5px] font-bold',
                                selectedMeta.prev_delta.delta_pct >= 0
                                  ? 'text-[var(--accent)]'
                                  : 'text-[var(--text-muted)]'
                              )}
                            >
                              {selectedMeta.prev_delta.delta_pct >= 0 ? '+' : ''}
                              {selectedMeta.prev_delta.delta_pct}%
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 px-3 py-2">
                        <div className="hud-mono-label text-[var(--text-muted)]">HIGH IMPACT</div>
                        <div className="mt-0.5 font-mono text-[17px] font-extrabold text-[var(--accent)] tabular-nums">
                          {selectedMeta.high_impact_count || 0}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 px-3 py-2">
                        <div className="hud-mono-label text-[var(--text-muted)]">FULLTEXT</div>
                        <div className="mt-0.5 flex items-baseline gap-1 font-mono tabular-nums">
                          <span className="text-[17px] font-extrabold text-[var(--signal)]">
                            {selectedMeta.fulltext_count || 0}
                          </span>
                          {selectedMeta.fulltext_pct != null && (
                            <span className="text-[10.5px] text-[var(--text-muted)]">
                              {selectedMeta.fulltext_pct}%
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 px-3 py-2">
                        <div className="hud-mono-label text-[var(--text-muted)]">BUDGET / DUE</div>
                        <div className="mt-0.5 font-mono text-[17px] font-extrabold text-[var(--text-primary)] tabular-nums">
                          {selectedMeta.budget_count || 0}/{selectedMeta.deadline_count || 0}
                        </div>
                      </div>
                    </div>

                    {(selectedMeta.top_categories?.length > 0 ||
                      selectedMeta.top_keywords?.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <HorizontalBarSvgChart
                          title="TOP DOMAINS"
                          items={selectedMeta.top_categories}
                          labelKey="name"
                          color="var(--accent)"
                        />
                        <HorizontalBarSvgChart
                          title="TOP POLICY KEYWORDS"
                          items={selectedMeta.top_keywords}
                          labelKey="label"
                          color="var(--signal)"
                        />
                      </div>
                    )}
                  </div>
                )}

                {isEditing ? (
                  <div className="flex flex-col gap-3">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      aria-label="보고서 제목 편집"
                      className="h-10 rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 text-[14px] font-bold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                    {bookmarks.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                        <span className="hud-mono-label text-[var(--text-muted)] mr-1">
                          CITE BOOKMARK:
                        </span>
                        {bookmarks.slice(0, 6).map((bm) => (
                          <button
                            key={bm.id}
                            type="button"
                            onClick={() => insertBookmarkCitation(bm)}
                            className="max-w-[200px] truncate rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            title={`클릭하여 [#${bm.id}] 인용 줄 추가`}
                          >
                            + #{bm.id} {(bm.translated_title || bm.title || '').slice(0, 18)}
                          </button>
                        ))}
                      </div>
                    )}
                    <div
                      className={cn(
                        'grid gap-4',
                        splitPreview ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
                      )}
                    >
                      <textarea
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        rows={24}
                        aria-label="보고서 마크다운 본문 편집"
                        className="w-full rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                      />
                      {splitPreview && (
                        <div className="max-h-[600px] overflow-y-auto rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 p-4">
                          <MarkdownViewer
                            content={editContent}
                            onOpenPolicyById={onOpenPolicyById}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <MarkdownViewer
                    content={selectedReport.content}
                    onOpenPolicyById={onOpenPolicyById}
                  />
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <OrbitalRing size={72} label="DOC" />
            <p className="text-[14px] font-bold text-[var(--text-primary)]">
              작성된 브리핑 보고서가 없습니다
            </p>
            <Button variant="primary" size="sm" onClick={() => setSynthOpen(true)}>
              <Plus size={13} />
              <span>첫 동향 보고서 편찬</span>
            </Button>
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
          deleteTarget ? `'${deleteTarget.title}' 보고서가 아카이브에서 영구 삭제됩니다.` : ''
        }
        confirmLabel="삭제"
        cancelLabel="취소"
        danger
        onConfirm={() => {
          if (deleteTarget && onDeleteReport) onDeleteReport(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
