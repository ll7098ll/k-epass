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
  Search,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Columns2,
  GitCompareArrows,
  X,
  GraduationCap,
  Flame,
  Cpu,
  FileCode2,
} from 'lucide-react';
import MarkdownViewer from './MarkdownViewer';
import { BrandMark } from '../brand/BrandLogo';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppSelect, SearchableSelect } from '../ui/Select';
import { AppAlertDialog } from '../ui/Dialog';
import { AppCheckbox } from '../ui/Controls';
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
  { value: '', label: '전체' },
  { value: '7', label: '7일' },
  { value: '30', label: '30일' },
  { value: '90', label: '90일' },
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
  const rowH = 26;
  const padTop = 6;
  const svgH = padTop + shown.length * rowH + 4;

  return (
    <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="mb-2 text-[11.5px] font-bold text-[var(--text-secondary)]">{title}</div>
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
                height="13"
                rx="4"
                fill="var(--bg-subtle)"
              />
              <rect
                x="118"
                y="3"
                width={barW}
                height="13"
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

  // 아카이브 검색 · 비교 상태
  const [archiveSearch, setArchiveSearch] = useState('');
  const [compareMode, setCompareMode] = useState(false);
  const [compareReportId, setCompareReportId] = useState(null);

  // 편집 · 내보내기 상태
  const [copied, setCopied] = useState(false);
  const [approvalBox, setApprovalBox] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editingReportId, setEditingReportId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [splitPreview, setSplitPreview] = useState(true);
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
    setSchoolLevel(activeOpsFilters.schoolLevel || '전체');
    setImpactLevel(activeOpsFilters.impactLevel || '전체');
    setKeyword(activeOpsFilters.keyword ? String(activeOpsFilters.keyword).trim() : '');
    setDaysAgo(activeOpsFilters.daysAgo ? String(activeOpsFilters.daysAgo) : '');
  };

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
    () => (compareMode && compareReportId ? reports.find((r) => r.id === compareReportId) || null : null),
    [compareMode, compareReportId, reports]
  );
  const compareMeta = useMemo(() => parseReportMeta(compareReport), [compareReport]);

  const compareDiff = useMemo(() => {
    if (!selectedMeta || !compareMeta) return null;
    const curKws = new Set((selectedMeta.top_keywords || []).map((k) => k.label));
    const prevKws = new Set((compareMeta.top_keywords || []).map((k) => k.label));
    return {
      docsDelta: Number(selectedMeta.total_docs || 0) - Number(compareMeta.total_docs || 0),
      highDelta: Number(selectedMeta.high_impact_count || 0) - Number(compareMeta.high_impact_count || 0),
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
      collectionId: template === 'workspace_review' && collectionId !== 'all' ? Number(collectionId) : null,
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

  const handleOfficialExport = (format) => {
    if (!selectedReport) return;
    const safeName = (selectedReport.title || `report_${selectedReport.id}`).replace(/[/\\:*?"<>|]/g, '_');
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
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMd = () => {
    if (!selectedReport) return;
    const blob = new Blob([selectedReport.content], { type: 'text/markdown;charset=utf-8' });
    downloadBlobFile(blob, `${selectedReport.title}.md`);
  };

  const scrollToHeading = (id) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="reports-layout grid grid-cols-1 gap-5 lg:grid-cols-[316px_minmax(0,1fr)] items-start">
      {/* 좌측 사이드바: 차세대 보고서 스튜디오 & 아카이브 */}
      <aside className="reports-sidebar flex flex-col gap-3.5 lg:sticky lg:top-[calc(var(--header-height)+20px)]">
        {/* 보고서 스튜디오 생성기 */}
        <div className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] [box-shadow:var(--surface-highlight),var(--shadow-xs)] flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles size={14} />
            </span>
            <div>
              <h2 className="text-[14px] font-bold tracking-[-0.02em] text-[var(--text-primary)] leading-tight">
                보고서 스튜디오
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                5종 템플릿 · 정책 핵심어 · 원문 발췌 자동 편찬
              </p>
            </div>
          </div>

          {/* 5종 템플릿 선택 */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11.5px] font-bold text-[var(--text-secondary)]">보고서 유형</span>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="보고서 템플릿 선택">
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
                      'rounded-[9px] border px-2.5 py-2 text-left text-[11.5px] font-semibold transition-all leading-tight',
                      idx === REPORT_TEMPLATE_OPTIONS.length - 1 && 'col-span-2',
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-[var(--shadow-xs)]'
                        : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {tpl.shortLabel}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              {activeTemplateObj.description}
            </p>
          </div>

          {/* 보관함·검토 템플릿 전용 컬렉션 선택 */}
          {template === 'workspace_review' && collections.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-bold text-[var(--text-secondary)]">대상 보관함 폴더</span>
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

          {/* 주제 분야 + 특정 정책 의제 키워드 */}
          {template !== 'workspace_review' && (
            <>
              {activeOpsFilters &&
                (activeOpsFilters.category !== '전체' ||
                  activeOpsFilters.docType !== '전체' ||
                  activeOpsFilters.region !== '전체' ||
                  (activeOpsFilters.schoolLevel && activeOpsFilters.schoolLevel !== '전체') ||
                  (activeOpsFilters.impactLevel && activeOpsFilters.impactLevel !== '전체') ||
                  Boolean(activeOpsFilters.keyword?.trim()) ||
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

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="report-theme-select"
                  className="text-[11px] font-bold text-[var(--text-secondary)]"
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

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="report-keyword-input"
                  className="text-[11px] font-bold text-[var(--text-secondary)]"
                >
                  정책 의제 키워드 (선택)
                </label>
                <div className="relative">
                  <Search
                    size={12.5}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    id="report-keyword-input"
                    type="text"
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="예: 늘봄학교, 유보통합, AI 디지털교과서"
                    className="h-8.5 w-full rounded-[9px] border border-[var(--border-default)] bg-[var(--bg-canvas)] pl-7.5 pr-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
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

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-[var(--text-secondary)]">학교급</span>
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
                  <span className="text-[11px] font-bold text-[var(--text-secondary)]">영향도</span>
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

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold text-[var(--text-secondary)]">분석 기간</span>
                <div
                  role="group"
                  aria-label="보고서 분석 기간"
                  className="grid grid-cols-5 gap-0.5 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
                >
                  {PERIOD_OPTIONS.map((p) => {
                    const active = daysAgo === p.value;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setDaysAgo(p.value)}
                        className={cn(
                          'h-7 rounded-[7px] text-[11.5px] font-medium transition-all',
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
                {daysAgo === 'custom' && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      aria-label="시작일"
                      className="h-8 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[11.5px] text-[var(--text-primary)]"
                    />
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      aria-label="종료일"
                      className="h-8 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[11.5px] text-[var(--text-primary)]"
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {/* 포함 섹션 커스터마이즈 (접이식) */}
          <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <button
              type="button"
              onClick={() => setShowSectionPicker((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-[11.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal size={12} />
                <span>포함 섹션 선택 ({selectedSections.length}/{REPORT_SECTION_OPTIONS.length})</span>
              </span>
              {showSectionPicker ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            {showSectionPicker && (
              <div className="border-t border-[var(--border-subtle)] px-3 py-2 flex flex-col gap-1.5 max-h-[190px] overflow-y-auto">
                {REPORT_SECTION_OPTIONS.map((sec) => {
                  const checked = selectedSections.includes(sec.id);
                  return (
                    <label
                      key={sec.id}
                      className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]"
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

          {/* 선택형 로컬 AI 시사점 보강 옵션 (활성 시에만 표시) */}
          {localAiAvailable && (
            <label className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/60 px-3 py-2 text-[11.5px] font-semibold text-[var(--accent)] cursor-pointer">
              <span className="inline-flex items-center gap-1.5">
                <Cpu size={13} />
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
            size="md"
            className="w-full"
            disabled={isGenerating}
            onClick={handleGenerateClick}
          >
            <FileText size={14} className={isGenerating ? 'icon-spin' : undefined} />
            <span>{isGenerating ? '보고서 편찬 중...' : `${activeTemplateObj.shortLabel} 보고서 편찬`}</span>
          </Button>

          {bookmarksCount > 0 && onGenerateBookmarkReport && template !== 'workspace_review' && (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              disabled={isGenerating}
              onClick={onGenerateBookmarkReport}
            >
              <Bookmark size={13} />
              <span>저장한 자료 {bookmarksCount}건 검토 보고서</span>
            </Button>
          )}
        </div>

        {/* 이전 보고서 보관함 (검색 + 2건 비교 지원) */}
        <div className="rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-xs)] flex flex-col gap-2 max-h-[440px]">
          <div className="flex items-center justify-between px-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
              <BookMarked size={13} className="text-[var(--accent)]" />
              <span>보고서 아카이브</span>
              <Badge variant="neutral" size="xs" className="tabular-nums">
                {reports.length}
              </Badge>
            </span>
            {reports.length >= 2 && (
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
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold transition-colors',
                  compareMode
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                <GitCompareArrows size={11} />
                <span>비교</span>
              </button>
            )}
          </div>

          {reports.length > 3 && (
            <div className="relative px-1">
              <Search
                size={12}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="아카이브 검색..."
                className="h-7.5 w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-7 pr-2 text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          <div className="flex flex-col gap-1 overflow-y-auto pr-0.5">
            {filteredReports.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-[var(--text-muted)]">
                표시할 보고서가 없습니다.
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
                      'group relative flex w-full flex-col gap-1 rounded-[10px] border px-3 py-2 text-left transition-all',
                      isSelected
                        ? 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
                        : isCompared
                          ? 'border-[var(--status-warm)] bg-[var(--bg-subtle)]'
                          : 'border-transparent hover:bg-[var(--bg-hover)]'
                    )}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-[var(--accent)]"
                      />
                    )}
                    <div className="flex items-center justify-between gap-1 text-[10.5px] text-[var(--text-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={10} />
                        {rep.report_date}
                      </span>
                      <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.2 text-[10px] font-semibold text-[var(--text-secondary)]">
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
        </div>
      </aside>

      {/* 우측: 에디토리얼 공문서 열람 · 시각 요약 · 분할 편집 시트 */}
      <section
        aria-label="보고서 본문"
        data-theme={paperPreview ? 'light' : undefined}
        className={cn(
          'report-sheet rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-6 sm:px-9 sm:py-8 shadow-[var(--shadow-sm)] min-w-0',
          paperPreview && 'bg-white text-[#141923]'
        )}
      >
        {selectedReport ? (
          <>
            {/* A4 인쇄 전용 공식 공문서 헤더 */}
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

            {/* 화면용 상단 툴바 */}
            <div className="report-canvas-toolbar flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-default)] pb-5 mb-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--text-muted)] tabular-nums">
                  <Badge variant="accent" size="xs">
                    {TEMPLATE_SHORT_MAP[selectedReport.template_type] || '종합 동향'}
                  </Badge>
                  {selectedReport.report_source === 'hybrid_llm' && (
                    <Badge variant="signal" size="xs">
                      로컬 AI 보강
                    </Badge>
                  )}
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
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSplitPreview((v) => !v)}
                      title="분할 미리보기 전환"
                    >
                      <Columns2 size={13} />
                      <span>{splitPreview ? '편집만' : '분할 미리보기'}</span>
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setEditingReportId(null)}>
                      취소
                    </Button>
                    <Button variant="primary" size="sm" onClick={handleSaveEdit} disabled={savingEdit}>
                      <Save size={13} />
                      <span>{savingEdit ? '저장 중...' : '저장'}</span>
                    </Button>
                  </>
                )}

                {!isEditing && (
                  <>
                    <label
                      className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 h-8 text-[11.5px] font-medium text-[var(--text-secondary)] cursor-pointer select-none"
                      title="HWPX·DOCX·HTML·인쇄 시 공문서 상단 결재란 포함"
                    >
                      <AppCheckbox
                        checked={approvalBox}
                        onCheckedChange={setApprovalBox}
                        ariaLabel="결재란 포함"
                      />
                      <span>결재란</span>
                    </label>
                    <Button variant="secondary" size="sm" onClick={handleCopy}>
                      {copied ? (
                        <Check size={13} className="text-[var(--status-ok)]" />
                      ) : (
                        <Copy size={13} />
                      )}
                      <span>{copied ? '복사됨' : '복사'}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleOfficialExport('hwpx')}
                      title="아래아한글 표준 공문서(.hwpx)로 내보내기"
                    >
                      <Download size={13} />
                      <span>HWPX</span>
                    </Button>
                    {!IS_STATIC_MODE && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleOfficialExport('docx')}
                        title="MS Word(.docx)로 내보내기"
                      >
                        <Download size={13} />
                        <span>DOCX</span>
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleOfficialExport('html')}
                      title="단독 열람·보관용 A4 HTML 내보내기"
                    >
                      <FileCode2 size={13} />
                      <span>HTML</span>
                    </Button>
                    <Button variant="secondary" size="sm" onClick={handleDownloadMd}>
                      <Download size={13} />
                      <span>.md</span>
                    </Button>
                    <Button variant="primary" size="sm" onClick={() => window.print()}>
                      <Printer size={13} />
                      <span>A4 인쇄</span>
                    </Button>
                  </>
                )}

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

            {/* 2개 보고서 비교 배너 */}
            {compareMode && compareReport && (
              <div className="report-compare-banner mb-5 rounded-[13px] border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[var(--accent)]">
                    <GitCompareArrows size={14} />
                    <span>보고서 비교: 현재 보고서 vs {compareReport.title}</span>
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
                    <X size={14} />
                  </button>
                </div>
                {compareDiff ? (
                  <div className="flex flex-wrap items-center gap-2 text-[12px] tabular-nums">
                    <Badge variant="neutral" size="xs">
                      문서 수 {compareDiff.docsDelta >= 0 ? `+${compareDiff.docsDelta}` : compareDiff.docsDelta}건
                    </Badge>
                    <Badge variant="neutral" size="xs">
                      주요 정책(HIGH) {compareDiff.highDelta >= 0 ? `+${compareDiff.highDelta}` : compareDiff.highDelta}건
                    </Badge>
                    <Badge variant="neutral" size="xs">
                      원문 전문 {compareDiff.fullDelta >= 0 ? `+${compareDiff.fullDelta}` : compareDiff.fullDelta}건
                    </Badge>
                    {compareDiff.addedKeywords.length > 0 && (
                      <span className="text-[var(--text-secondary)]">
                        <strong className="text-[var(--status-ok)]">신규 상위어:</strong>{' '}
                        {compareDiff.addedKeywords.join(', ')}
                      </span>
                    )}
                    {compareDiff.droppedKeywords.length > 0 && (
                      <span className="text-[var(--text-secondary)]">
                        <strong className="text-[var(--text-muted)]">이탈어:</strong>{' '}
                        {compareDiff.droppedKeywords.join(', ')}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    구버전 보고서에는 구조화 메타데이터가 없어 신규 편찬 보고서 간 비교 시 상세 증감이 표시됩니다.
                  </p>
                )}
              </div>
            )}

            {/* 비주얼 다이제스트 (KPI 4카드 + SVG 막대 차트 2종, A4 인쇄 포함) */}
            {!isEditing && selectedMeta && selectedMeta.total_docs > 0 && (
              <div className="report-visual-digest mb-6 flex flex-col gap-3">
                <div className="report-kpi-grid grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">분석 문서</div>
                    <div className="mt-0.5 flex items-baseline gap-1.5">
                      <span className="text-[18px] font-extrabold text-[var(--text-primary)] tabular-nums">
                        {selectedMeta.total_docs}건
                      </span>
                      {selectedMeta.prev_delta && (
                        <span
                          className={cn(
                            'text-[11px] font-bold tabular-nums',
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
                  <div className="rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">주요 정책 (HIGH)</div>
                    <div className="mt-0.5 text-[18px] font-extrabold text-[var(--accent)] tabular-nums">
                      {selectedMeta.high_impact_count || 0}건
                    </div>
                  </div>
                  <div className="rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">원문·첨부 전문</div>
                    <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                      <span className="text-[18px] font-extrabold text-[var(--text-primary)]">
                        {selectedMeta.fulltext_count || 0}건
                      </span>
                      {selectedMeta.fulltext_pct != null && (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          ({selectedMeta.fulltext_pct}%)
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">예산 · 일정 추출</div>
                    <div className="mt-0.5 text-[18px] font-extrabold text-[var(--text-primary)] tabular-nums">
                      {selectedMeta.budget_count || 0} / {selectedMeta.deadline_count || 0}건
                    </div>
                  </div>
                </div>

                {(selectedMeta.top_categories?.length > 0 || selectedMeta.top_keywords?.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <HorizontalBarSvgChart
                      title="정책 분야 분포 (Top 6)"
                      items={selectedMeta.top_categories}
                      labelKey="name"
                      color="var(--accent)"
                    />
                    <HorizontalBarSvgChart
                      title="핵심 정책 키워드 (Top 6)"
                      items={selectedMeta.top_keywords}
                      labelKey="label"
                      color="var(--cat-curriculum)"
                    />
                  </div>
                )}
              </div>
            )}

            {/* 챕터 빠른 이동 TOC 필 바 */}
            {tocHeadings.length > 0 && !isEditing && (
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

            {/* 편집기(분할 라이브 미리보기 + 북마크 인용 원클릭 삽입) 또는 열람 뷰어 */}
            {isEditing ? (
              <div className="flex flex-col gap-3">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  aria-label="보고서 제목 편집"
                  className="h-10 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3.5 text-[14px] font-bold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                {bookmarks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                    <span className="text-[11px] font-bold text-[var(--text-muted)] mr-1">
                      보관함 인용 삽입:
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
                <div className={cn('grid gap-4', splitPreview ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1')}>
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    rows={24}
                    aria-label="보고서 마크다운 본문 편집"
                    className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                  {splitPreview && (
                    <div className="max-h-[600px] overflow-y-auto rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                      <MarkdownViewer content={editContent} onOpenPolicyById={onOpenPolicyById} />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <MarkdownViewer content={selectedReport.content} onOpenPolicyById={onOpenPolicyById} />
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
              왼쪽 보고서 스튜디오에서 템플릿과 분석 범위를 선택해 첫 공문서 보고서를 편찬해 보세요.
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
