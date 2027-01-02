export const POLICY_CATEGORY_OPTIONS = [
  { value: '전체', label: '전체', colorVar: 'var(--accent)' },
  { value: 'AI/디지털 교육', label: 'AI·디지털', colorVar: 'var(--cat-ai)' },
  { value: '대입·수능·평가', label: '대입·수능', colorVar: 'var(--cat-exam)' },
  { value: '교육과정·수업', label: '교육과정·수업', colorVar: 'var(--cat-curriculum)' },
  { value: '고등교육·대학', label: '대학·고등', colorVar: 'var(--cat-higher)' },
  { value: '진로·직업·평생', label: '진로·평생', colorVar: 'var(--cat-career)' },
  { value: '유아·돌봄·복지', label: '유아·돌봄', colorVar: 'var(--cat-care)' },
  { value: '특수·다문화·포용', label: '특수·다문화', colorVar: 'var(--cat-inclusion)' },
  { value: '교원·연수·인사', label: '교원·연수', colorVar: 'var(--cat-teacher)' },
  { value: '교권/안전', label: '교권·안전', colorVar: 'var(--cat-safety)' },
  { value: '교육행정·재정·자치', label: '행정·재정', colorVar: 'var(--cat-admin)' },
  { value: '글로벌 교육동향', label: '해외 동향', colorVar: 'var(--cat-global)' },
  { value: '초중등교육', label: '초중등', colorVar: 'var(--cat-k12)' },
];

export const POLICY_CATEGORIES = POLICY_CATEGORY_OPTIONS.map((c) => c.value);

const CATEGORY_LABEL_MAP = Object.fromEntries(
  POLICY_CATEGORY_OPTIONS.map((c) => [c.value, c.label])
);

const CATEGORY_COLOR_MAP = Object.fromEntries(
  POLICY_CATEGORY_OPTIONS.map((c) => [c.value, c.colorVar])
);

const CATEGORY_COLOR_ALIASES = {
  'AI·디지털 교육': 'var(--cat-ai)',
  '고등교육': 'var(--cat-higher)',
  '교육 복지/늘봄': 'var(--cat-care)',
  '교권·안전·인성': 'var(--cat-safety)',
  '지역·교육특구': 'var(--cat-care)',
};

export function getCategoryLabel(value) {
  if (!value) return '';
  return CATEGORY_LABEL_MAP[value] || value;
}

export function getCategoryColorVar(value) {
  if (!value) return 'var(--accent)';
  return CATEGORY_COLOR_MAP[value] || CATEGORY_COLOR_ALIASES[value] || 'var(--accent)';
}

export const REPORT_THEMES = [
  { value: '전체 종합', label: '전체 종합' },
  ...POLICY_CATEGORY_OPTIONS.filter((c) => c.value !== '전체'),
];

export const DOC_TYPE_OPTIONS = [
  { value: '전체', label: '모든 유형' },
  { value: 'press', label: '보도자료' },
  { value: 'research', label: '국책연구' },
  { value: 'media', label: '교육언론' },
  { value: 'legislation', label: '정책·입법' },
  { value: 'academic', label: '해외·학술' },
];

export const DOC_TYPE_LABEL = {
  press: '보도자료',
  research: '국책연구',
  media: '교육언론',
  legislation: '정책·입법',
  academic: '해외·학술',
};

export const POLICY_REGIONS = [
  { value: '전체', label: '모든 지역' },
  { value: '전국/중앙', label: '중앙·교육부' },
  { value: '서울', label: '서울' },
  { value: '경기', label: '경기' },
  { value: '인천', label: '인천' },
  { value: '부산', label: '부산' },
  { value: '대구', label: '대구' },
  { value: '울산', label: '울산' },
  { value: '대전', label: '대전' },
  { value: '세종', label: '세종' },
  { value: '강원', label: '강원' },
  { value: '충북', label: '충북' },
  { value: '충남', label: '충남' },
  { value: '전북', label: '전북' },
  { value: '광주·전남', label: '광주·전남' },
  { value: '경북', label: '경북' },
  { value: '경남', label: '경남' },
  { value: '제주', label: '제주' },
  { value: '해외', label: '해외·국제기구' },
];

export const SCHOOL_LEVEL_OPTIONS = [
  { value: '전체', label: '모든 학교급' },
  { value: '유아/보육', label: '유아·보육' },
  { value: '초등', label: '초등' },
  { value: '중고등', label: '중·고등' },
  { value: '대학/고등교육', label: '대학·고등' },
  { value: '평생/직업', label: '평생·직업' },
];

export const IMPACT_LEVEL_OPTIONS = [
  { value: '전체', label: '전체 영향도' },
  { value: 'HIGH', label: '주요 정책 (HIGH)' },
  { value: 'MEDIUM', label: '일반 정책 (MEDIUM)' },
  { value: 'LOW', label: '참고 동향 (LOW)' },
];

export const REPORT_TEMPLATE_OPTIONS = [
  {
    id: 'executive',
    label: '종합 정책 동향 보고서',
    shortLabel: '종합 동향',
    description: '정책 키워드·분야 증감·심층 발췌·일정/예산·목록을 모두 담은 표준 공문서',
    defaultSections: ['summary', 'keywords', 'distribution', 'briefs', 'deadlines_budgets', 'domestic_list', 'global_list'],
  },
  {
    id: 'issue_deep_dive',
    label: '특정 정책 의제 심층 분석',
    shortLabel: '의제 심층',
    description: '학술→연구→입법→교육부·시도→언론 5단계 생애주기와 심층 발췌 중심',
    defaultSections: ['summary', 'lifecycle', 'briefs', 'deadlines_budgets', 'keywords', 'domestic_list', 'global_list'],
  },
  {
    id: 'comparative',
    label: '시도·국내외 비교 벤치마킹',
    shortLabel: '시도·해외 비교',
    description: '전국 시도교육청 확산 대조와 국내 vs 해외(OECD·주요국) 교차 분석',
    defaultSections: ['summary', 'regional_compare', 'global_compare', 'keywords', 'briefs', 'domestic_list', 'global_list'],
  },
  {
    id: 'one_page_brief',
    label: '원페이지 핵심 브리핑',
    shortLabel: '원페이지',
    description: '결재·보고 직전 1~2쪽 분량으로 KPI·Top 5 브리프·일정/예산 압축',
    defaultSections: ['summary', 'briefs', 'deadlines_budgets', 'keywords'],
  },
  {
    id: 'workspace_review',
    label: '보관함·실무 검토 종합',
    shortLabel: '보관함·검토',
    description: '스크랩한 정책과 실무자 검토 상태·메모를 단계별로 묶어 정리',
    defaultSections: ['summary', 'workspace_memos', 'briefs', 'deadlines_budgets', 'keywords'],
  },
];

export const REPORT_SECTION_OPTIONS = [
  { id: 'summary', label: '요약 · 급상승 의제' },
  { id: 'lifecycle', label: '정책 생애주기 5단계' },
  { id: 'regional_compare', label: '시도교육청 확산·비교' },
  { id: 'global_compare', label: '국내 vs 해외 대조' },
  { id: 'workspace_memos', label: '보관함 검토·실무 메모' },
  { id: 'briefs', label: '주요 정책 심층 브리프' },
  { id: 'deadlines_budgets', label: '시행·마감 일정 & 예산' },
  { id: 'keywords', label: '정책 키워드·연계 쌍' },
  { id: 'distribution', label: '분야·권역별 현황' },
  { id: 'domestic_list', label: '국내 자료 목록' },
  { id: 'global_list', label: '국외 자료 목록' },
];

