const BASE_URL = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') + '/';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10분 TTL (장시간 열린 탭도 주기적 스냅샷 갱신 반영)
const FUTURE_TOLERANCE_MS = 86400 * 1000;

const cache = {
  documents: null,
  stats: null,
  insights: null,
  insightsWithDocs: null,
  taxonomy: null,
  reports: null,
  autosave: null,
};

const STATIC_FACET_META = {
  program: '제도·사업',
  law: '법령·규제',
  finance: '재정·자원',
  issue: '현안·대상',
  global: '국제·비교',
};

const STATIC_POLICY_COMPOUND_RE =
  /(?:법|법안|시행령|조례|기본계획|종합계획|추진계획|로드맵|가이드라인|예산|교부금|기금|장학금|지원사업|시범사업|특구|학점제|전형|평가제|교육과정|교과서|돌봄|보육|급식|통합지원|거점센터)$/;

export function clearStaticApiCache() {
  for (const key of Object.keys(cache)) {
    cache[key] = null;
  }
}

let sessionReports = [];
const editedReportsMap = new Map();
const deletedReportIds = new Set();

const STATIC_WS_COLLECTIONS_KEY = 'kepass_static_collections';
const STATIC_WS_BOOKMARKS_KEY = 'kepass_static_bookmarks';
const STATIC_WATCH_RULES_KEY = 'kepass_static_watch_rules';

const DEFAULT_STATIC_COLLECTIONS = [
  { id: 1, name: '기본 보관함', color: '#2563eb', description: '저장한 주요 교육정책 자료' },
  { id: 2, name: '중점 검토', color: '#d97706', description: '실무 검토·보고서 인용 후보' },
  { id: 3, name: '업무 반영', color: '#16a34a', description: '학교·기관 업무 반영 완료' },
];

const REGION_ORDER_STATIC = [
  '전국/중앙', '서울', '경기', '인천', '부산', '대구', '울산', '대전', '세종',
  '강원', '충북', '충남', '전북', '광주·전남', '경북', '경남', '제주',
];

const SUBSTANTIVE_CATEGORIES_STATIC = [
  'AI/디지털 교육',
  '대입·수능·평가',
  '교육과정·수업',
  '고등교육·대학',
  '진로·직업·평생',
  '유아·돌봄·복지',
  '특수·다문화·포용',
  '교원·연수·인사',
  '교권/안전',
  '교육행정·재정·자치',
  '초중등교육',
];

const CROSS_LINGUAL_CONCEPTS_STATIC = [
  { domestic_term: 'AI·디지털', global_term: 'AI / EdTech', ko: ['AI', '인공지능', '에듀테크', '디지털', '교과서'], en: ['AI', 'Artificial Intelligence', 'EdTech', 'Digital', 'Technology'] },
  { domestic_term: '교원 정책', global_term: 'Teacher Workforce', ko: ['교원', '교사', '교권', '연수'], en: ['Teacher', 'Teaching', 'Educator', 'Workforce'] },
  { domestic_term: '고등·대학', global_term: 'Higher Education', ko: ['대학', '입시', '고등교육', '글로컬'], en: ['Higher Education', 'University', 'College', 'Admissions'] },
  { domestic_term: '유아·돌봄', global_term: 'Early Childhood', ko: ['유보통합', '늘봄학교', '유치원', '돌봄'], en: ['Early Childhood', 'Childcare', 'Early Years', 'Preschool'] },
  { domestic_term: '교육재정', global_term: 'Funding / Grant', ko: ['예산', '장학금', '재정', '지원'], en: ['Funding', 'Grant', 'Budget', 'Financial Aid'] },
  { domestic_term: '정서·안전', global_term: 'Student Wellbeing', ko: ['마음건강', '학교폭력', '안전', '상담'], en: ['Mental Health', 'Wellbeing', 'Safety', 'Student Support'] },
];

const CROSS_LINGUAL_EQUIVALENTS_STATIC = {
  'Higher Education': '대학',
  'Early Childhood': '영유아·보육',
  'Teacher Policy': '교원',
  'Skills & Vocational': '직업계고',
  'Student Assessment': '학력평가',
  'Education Equity': '교육격차',
  'Deep Learning': 'AI',
  'School Policy': '교육과정',
  STEM: '수업혁신',
};

const STATIC_KO_STOPWORDS = new Set([
  '교육정책', '관련', '위한', '위해', '함께', '만드는', '통해', '대한', '대해', '따른', '통한',
  '개최', '실시', '운영', '발표', '추진', '선정', '마련', '강화', '확대', '지원',
  '계획', '방안', '사업', '안내', '공고', '모집', '시행', '진행', '개선', '제고',
  '구축', '활성화', '조성', '도입', '확산', '점검', '평가', '결과', '현황', '대상',
  '참여', '협력', '연계', '소통', '공감', '나눔', '우수', '사례', '현장', '중심',
  '기반', '맞춤', '맞춤형', '통합', '종합', '체계', '공유', '사항', '정책', '관내',
  '보도자료', '보도자료실', '공문서', '게시물', '게시물입니다', '홍보관', '소식',
  '기사', '뉴스', '단독', '속보', '자막뉴스', '공식', '홈페이지', '웹사이트', '공문',
  '배포', '자료', '제공', '확인', '열람', '세부', '주요', '내용', '핵심', '관련해',
  '교육', '학교', '학생', '지역', '전국', '우리', '아이', '미래', '시대', '변화',
  '잇는', '만든다', '만드', '읽는', '나선다', '함께하', '키우', '쉽고', '찾아가',
  '더하기', '모색', '지적', '최고', '첨부', '사용', '공개', '연속', '확보',
  '이야기', '성과', '도전', '관계부처합동', '표창', '추석', '동행', '대한민국',
  '공동', '부담', 'tv', '중부매일', '교육행정·재정·자치', '직장어린이집', '설치의무',
  '미이행', '사업장', '명단공표', '위반사실', '공표', '영유아보육법', '교육부', '교육청',
  '시도교육청', '지원청', '교육지원청', '교육감', '곳으', '모색하', '간다', '만들어',
]);

const STATIC_EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'under',
  'education', 'educational', 'school', 'schools', 'student', 'students', 'learning',
  'department', 'ministry', 'government', 'federal', 'national', 'state', 'public',
  'guidance', 'report', 'reports', 'news', 'latest', 'update', 'updates', 'policy',
  'policies', 'program', 'programs', 'plan', 'plans', 'support', 'service', 'services',
  'world', 'international', 'global', 'country', 'countries', 'korea', 'mext', 'moe', 'dfe',
]);

const STATIC_NUMERIC_RE = /^(?:\d[\d,.-]*|[0-9]+(?:년|월|일|개|명|건|차|단계|호|조|억|만|원|배|위|점|등급|%|p|%p|학년도|학기|권역|곳|종|기))$/i;
const STATIC_REGIONAL_OFFICE_RE = /^[가-힣]+(?:시|도|광역시|특별시|특별자치시|특별자치도)?교육(?:청|지원청|원|소식|감)$/;
const STATIC_KO_VERB_ENDING_RE = /(?:합니다|입니다|습니다|됩니다|봅니다|줍니다|드립니다|바랍니다|하다|한다|했다|된다|됐다|있다|없다|않다|이다|하며|하고|하여|하는|되는|적인|으로|에서|까지|부터|하실|는다|선다|든다|함께하|찾아가)$/;
const STATIC_MEDIA_SUFFIX_RE = /(?:일보|신문|뉴스|투데이|저널|타임즈|타임스|경제|방송|통신|미디어|매일)$/;

const STATIC_VARIANT_TO_CANONICAL = {
  인공지능: 'AI',
  'ai 교육': 'AI',
  ai교육: 'AI',
  'artificial intelligence': 'AI',
  'ai 디지털교과서': 'AI 디지털교과서',
  디지털교과서: 'AI 디지털교과서',
  대학수학능력시험: '수능',
  대학입시: '대입',
  입시: '대입',
  수시모집: '수시',
  정시모집: '정시',
  늘봄: '늘봄학교',
  학폭: '학교폭력',
  교권: '교권보호',
  교사: '교원',
  연수: '교원연수',
  고등교육: '대학',
  글로컬: '글로컬대학',
  라이즈: 'RISE',
  sw교육: '소프트웨어·코딩',
  소프트웨어: '소프트웨어·코딩',
  코딩: '소프트웨어·코딩',
};

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

const DOC_TYPE_LABELS = {
  press: '보도자료',
  research: '국책연구',
  media: '교육언론',
  legislation: '정책·입법',
  academic: '해외·학술',
};

function makeJsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

async function loadJson(key, filename) {
  const entry = cache[key];
  const now = Date.now();
  if (entry && now - entry.fetchedAt < CACHE_TTL_MS) {
    return entry.data;
  }
  const res = await fetch(`${BASE_URL}data/${filename}`, { cache: 'no-cache' });
  if (!res.ok) {
    if (entry) return entry.data;
    throw new Error(`정적 스냅샷(${filename})을 불러오지 못했습니다 (${res.status})`);
  }
  const data = await res.json();
  cache[key] = { data, fetchedAt: now };
  return data;
}

async function loadTaxonomyOptional() {
  try {
    return await loadJson('taxonomy', 'taxonomy.json');
  } catch {
    return null;
  }
}

function resolveStaticFacet(term, taxonomy = null) {
  const map = taxonomy?.keyword_facets || taxonomy?.keyword_facet_map || null;
  if (map && map[term]) return map[term];
  if (/^[A-Za-z0-9\s\-&]+$/.test(term)) return 'global';
  if (/(?:법|법안|시행령|조례|가이드라인|기본계획|종합계획|로드맵)$/.test(term)) return 'law';
  if (/(?:예산|교부금|기금|장학금|재정|추경|수당|등록금|처우개선)$/.test(term)) return 'finance';
  if (/(?:특구|학점제|교과서|늘봄|유보통합|전형|수능|대입|지원사업|시범사업|교육과정|연수|글로컬|RISE)/.test(term)) {
    return 'program';
  }
  return 'issue';
}

function parseDateMs(iso) {
  if (!iso) return 0;
  const normalized = iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function parseValidPublishedMs(iso, nowMs = Date.now()) {
  const ms = parseDateMs(iso);
  if (ms <= 0 || ms > nowMs + FUTURE_TOLERANCE_MS) return 0;
  return ms;
}

function computeSafeAnchorMs(docs, nowMs = Date.now()) {
  let latestValid = 0;
  for (const d of docs) {
    const ms = parseValidPublishedMs(d.published_at, nowMs);
    if (ms > latestValid) latestValid = ms;
  }
  if (latestValid <= 0) return nowMs;
  return Math.min(nowMs, latestValid);
}

function toDateStr(iso) {
  if (!iso) return '';
  return String(iso).slice(0, 10);
}

function splitKeywords(raw, { taxonomy = null, keywordMode = 'policy' } = {}) {
  if (!raw) return [];
  const rawStr = String(raw);
  if (rawStr.includes('게시물입니다') || rawStr.includes('강화합니다') || rawStr.includes('직장어린이집')) {
    return [];
  }
  const variantMap = taxonomy?.variant_to_canonical || null;
  const facetMap = taxonomy?.keyword_facets || taxonomy?.keyword_facet_map || null;
  const extraKoStops = taxonomy?.ko_stopwords ? new Set(taxonomy.ko_stopwords) : null;
  const extraEnStops = taxonomy?.en_stopwords ? new Set(taxonomy.en_stopwords) : null;

  const seen = new Set();
  const out = [];
  for (const part of rawStr.split(',')) {
    const cleaned = part.trim().replace(/^#+/, '');
    if (!cleaned || cleaned.length < 2) continue;
    const low = cleaned.toLowerCase();
    const mapped = (variantMap && variantMap[low]) || STATIC_VARIANT_TO_CANONICAL[low];
    const canonical = mapped || cleaned;
    const isKnownPolicy = Boolean(mapped || (facetMap && facetMap[canonical]));

    if (!isKnownPolicy) {
      if (STATIC_NUMERIC_RE.test(canonical)) continue;
      const isEn = /^[A-Za-z0-9\s\-&]+$/.test(canonical);
      if (isEn) {
        if (canonical.length < 2 || STATIC_EN_STOPWORDS.has(low) || extraEnStops?.has(low)) continue;
        if (canonical.length === 2 && canonical !== 'AI' && canonical !== 'IB') continue;
      } else {
        if (canonical.length > 14) continue;
        if (STATIC_KO_STOPWORDS.has(canonical) || STATIC_KO_STOPWORDS.has(low) || extraKoStops?.has(canonical)) continue;
        if (STATIC_REGIONAL_OFFICE_RE.test(canonical)) continue;
        if (STATIC_KO_VERB_ENDING_RE.test(canonical)) continue;
        if (STATIC_MEDIA_SUFFIX_RE.test(canonical) && canonical !== '개인미디어') continue;
      }
      if (keywordMode === 'policy' && facetMap && !STATIC_POLICY_COMPOUND_RE.test(canonical)) {
        continue;
      }
    }
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(canonical);
    if (out.length >= 6) break;
  }
  return out;
}

function parseStaticSearch(raw) {
  const positives = [];
  const negatives = [];
  if (!raw) return { positives, negatives };
  const regex = /(-?)"([^"]+)"|(-?\S+)/g;
  let m;
  while ((m = regex.exec(raw.trim())) !== null) {
    let neg = false;
    let term = '';
    if (m[2] !== undefined) {
      neg = m[1] === '-';
      term = m[2].trim().toLowerCase();
    } else {
      const tok = (m[3] || '').trim();
      if (tok.toUpperCase() === 'AND' || tok.toUpperCase() === 'OR') continue;
      neg = tok.startsWith('-') && tok.length > 1;
      term = (neg ? tok.slice(1) : tok).toLowerCase();
    }
    if (!term) continue;
    if (neg) negatives.push(term);
    else positives.push(term);
  }
  return { positives, negatives };
}

function filterDocuments(allDocs, params) {
  const category = params.get('category');
  const docType = params.get('doc_type');
  const region = params.get('region');
  const schoolLevel = params.get('school_level');
  const impactLevel = params.get('impact_level');
  const daysAgo = Number(params.get('days_ago')) || 0;
  const search = (params.get('search') || '').trim();
  const { positives, negatives } = parseStaticSearch(search);

  const nowMs = Date.now();
  let cutoffMs = 0;
  if (daysAgo > 0) {
    const anchorMs = computeSafeAnchorMs(allDocs, nowMs);
    cutoffMs = anchorMs - daysAgo * 86400 * 1000;
  }

  return allDocs.filter((doc) => {
    if (category && category !== '전체' && doc.category !== category) return false;
    if (docType && docType !== '전체') {
      const dt = doc.doc_type || 'press';
      if (dt !== docType) return false;
    }
    if (region && region !== '전체') {
      const reg = doc.region || '';
      if (region === '해외') {
        if (!reg.startsWith('해외') && !reg.startsWith('국제기구')) return false;
      } else if (!reg.includes(region)) {
        return false;
      }
    }
    if (schoolLevel && schoolLevel !== '전체' && doc.school_level !== schoolLevel) return false;
    if (impactLevel && impactLevel !== '전체' && (doc.impact_level || 'MEDIUM') !== impactLevel.toUpperCase()) return false;
    if (cutoffMs > 0) {
      const pubMs = parseValidPublishedMs(doc.published_at, nowMs);
      if (pubMs === 0 || pubMs < cutoffMs) return false;
    }
    if (positives.length > 0 || negatives.length > 0) {
      const hay = [doc.title, doc.translated_title, doc.content, doc.attachment_text, doc.keywords, doc.source_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!positives.every((t) => hay.includes(t))) return false;
      if (negatives.some((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

function sortDocuments(docs, sortBy) {
  const arr = [...docs];
  const rank = (lvl) => (lvl === 'HIGH' ? 1 : lvl === 'MEDIUM' ? 2 : 3);
  if (sortBy === 'importance') {
    arr.sort((a, b) => rank(a.impact_level) - rank(b.impact_level) || parseDateMs(b.published_at) - parseDateMs(a.published_at));
  } else if (sortBy === 'oldest') {
    arr.sort((a, b) => parseDateMs(a.published_at) - parseDateMs(b.published_at));
  } else {
    arr.sort((a, b) => parseDateMs(b.published_at) - parseDateMs(a.published_at));
  }
  return arr;
}

function summarizeDocRef(doc) {
  const pubDate = toDateStr(doc.published_at);
  return {
    id: doc.id,
    title: doc.translated_title || doc.title,
    source_name: doc.source_name,
    region: doc.region || '기타',
    category: doc.category || '초중등교육',
    doc_type: doc.doc_type || 'press',
    impact_level: doc.impact_level || 'MEDIUM',
    published_at: doc.published_at,
    published_date: pubDate,
    url: doc.url,
  };
}

function detectCommunitiesStatic(nodeIds, edges, nodeCounts, nodeCategories, maxClusters = 6) {
  if (!nodeIds.length) return new Map();

  const adj = new Map(nodeIds.map((n) => [n, []]));
  for (const e of edges) {
    const w = Number(e.weight || 1) * (1 + Number(e.strength || 0));
    if (adj.has(e.source) && adj.has(e.target)) {
      adj.get(e.source).push([e.target, w]);
      adj.get(e.target).push([e.source, w]);
    }
  }

  const connected = nodeIds.filter((n) => (adj.get(n) || []).length > 0);
  const isolated = nodeIds.filter((n) => (adj.get(n) || []).length === 0);

  const labels = new Map(connected.map((n) => [n, n]));
  const ordered = [...connected].sort(
    (a, b) => (nodeCounts.get(b) || 0) - (nodeCounts.get(a) || 0) || a.localeCompare(b)
  );
  const degWeight = new Map(
    connected.map((n) => [n, (adj.get(n) || []).reduce((sum, [, w]) => sum + w, 0)])
  );

  for (let iter = 0; iter < 20; iter += 1) {
    let changed = false;
    for (const n of ordered) {
      const vote = new Map();
      const curLabel = labels.get(n);
      vote.set(curLabel, 0.55);
      for (const [nb, w] of adj.get(n) || []) {
        const damp = 1 / (1 + Math.log1p(degWeight.get(nb) || 1) * 0.35);
        const nbLbl = labels.get(nb);
        vote.set(nbLbl, (vote.get(nbLbl) || 0) + w * damp);
      }
      let bestLabel = curLabel;
      let bestScore = -Infinity;
      let bestCount = -1;
      for (const [lbl, sc] of vote.entries()) {
        const rounded = Math.round(sc * 1e6) / 1e6;
        const cnt = nodeCounts.get(lbl) || 0;
        if (
          rounded > bestScore ||
          (rounded === bestScore && cnt > bestCount) ||
          (rounded === bestScore && cnt === bestCount && lbl.localeCompare(bestLabel) < 0)
        ) {
          bestScore = rounded;
          bestCount = cnt;
          bestLabel = lbl;
        }
      }
      if (bestLabel !== curLabel) {
        labels.set(n, bestLabel);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const groups = new Map();
  for (const [n, lbl] of labels.entries()) {
    if (!groups.has(lbl)) groups.set(lbl, []);
    groups.get(lbl).push(n);
  }
  const sortedGroups = [...groups.values()].sort((a, b) => {
    const sumA = a.reduce((s, m) => s + (nodeCounts.get(m) || 0), 0);
    const sumB = b.reduce((s, m) => s + (nodeCounts.get(m) || 0), 0);
    return sumB - sumA || b.length - a.length || a[0].localeCompare(b[0]);
  });

  const clusterMap = new Map();
  const catToCluster = new Map();
  const addCatVote = (cat, cid, weight) => {
    if (!catToCluster.has(cat)) catToCluster.set(cat, new Map());
    const cm = catToCluster.get(cat);
    cm.set(cid, (cm.get(cid) || 0) + weight);
  };
  const topClusterForCat = (cat) => {
    const cm = catToCluster.get(cat);
    if (!cm || cm.size === 0) return null;
    return [...cm.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  };

  const connectedCap = Math.max(1, maxClusters - (isolated.length > 0 ? 1 : 0));
  sortedGroups.slice(0, connectedCap).forEach((members, idx) => {
    for (const m of members) {
      clusterMap.set(m, idx);
      addCatVote(nodeCategories.get(m) || '초중등교육', idx, nodeCounts.get(m) || 1);
    }
  });

  const fallbackCid = sortedGroups.length > 0 ? Math.min(sortedGroups.length, maxClusters - 1) : 0;

  for (const members of sortedGroups.slice(connectedCap)) {
    const catCnt = new Map();
    for (const m of members) {
      const c = nodeCategories.get(m) || '초중등교육';
      catCnt.set(c, (catCnt.get(c) || 0) + 1);
    }
    const domCat = [...catCnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '초중등교육';
    const targetCid = domCat === '글로벌 교육동향' ? fallbackCid : (topClusterForCat(domCat) ?? fallbackCid);
    for (const m of members) {
      clusterMap.set(m, targetCid);
      addCatVote(nodeCategories.get(m) || '초중등교육', targetCid, nodeCounts.get(m) || 1);
    }
  }

  for (const iso of isolated) {
    const cat = nodeCategories.get(iso) || '초중등교육';
    const targetCid = cat === '글로벌 교육동향' ? fallbackCid : (topClusterForCat(cat) ?? fallbackCid);
    clusterMap.set(iso, targetCid);
  }

  return clusterMap;
}

function computeClientInsights(docs, topN, minEdge, includeDocs, opts = {}) {
  const keywordMode = opts.keywordMode === 'broad' ? 'broad' : 'policy';
  const activeFacet = opts.facet && opts.facet !== 'all' ? opts.facet : null;
  const taxonomy = opts.taxonomy || null;
  const totalDocs = docs.length;
  const nowIso = new Date().toISOString();
  if (totalDocs === 0) {
    return {
      total_docs: 0,
      korean_count: 0,
      global_count: 0,
      high_impact_count: 0,
      unique_keyword_count: 0,
      keyword_mode: keywordMode,
      active_facet: activeFacet,
      facet_distribution: Object.entries(STATIC_FACET_META).map(([id, label]) => ({
        id,
        label,
        count: 0,
        keyword_count: 0,
      })),
      headline: '선택한 조건에 해당하는 정책 문서가 없습니다.',
      signals: [],
      wordcloud: [],
      network: {
        nodes: [],
        edges: [],
        clusters: [],
        doc_nodes: [],
        doc_edges: [],
        min_edge_applied: minEdge,
        density: 0,
      },
      category_distribution: [],
      doc_type_distribution: [],
      regional_top: [],
      timeline: [],
      burst_keywords: [],
      high_impact_docs: [],
      generated_at: nowIso,
    };
  }

  let koreanCount = 0;
  let globalCount = 0;
  let highImpactCount = 0;
  const catMap = new Map();
  const typeMap = new Map();
  const regMap = new Map();
  const dateMap = new Map();
  const kwDocs = new Map();
  const kwCats = new Map();
  const kwDates = new Map();
  const pairDocs = new Map();
  const docKeywords = new Map();

  const nowMs = Date.now();
  const anchorMs = computeSafeAnchorMs(docs, nowMs);
  const recent14dCutoff = anchorMs - 14 * 86400 * 1000;
  const recent7dCutoff = anchorMs - 7 * 86400 * 1000;
  const baseline35dCutoff = anchorMs - 35 * 86400 * 1000;

  for (const doc of docs) {
    if (doc.lang === 'ko') koreanCount += 1;
    else globalCount += 1;
    if (doc.impact_level === 'HIGH') highImpactCount += 1;

    const cat = doc.category || '미분류';
    catMap.set(cat, (catMap.get(cat) || 0) + 1);

    const dtype = doc.doc_type || 'press';
    typeMap.set(dtype, (typeMap.get(dtype) || 0) + 1);

    const reg = doc.region || '기타';
    regMap.set(reg, (regMap.get(reg) || 0) + 1);

    const validMs = parseValidPublishedMs(doc.published_at, nowMs);
    const dstr = validMs > 0 ? toDateStr(doc.published_at) : '';
    if (dstr) dateMap.set(dstr, (dateMap.get(dstr) || 0) + 1);

    const kws = splitKeywords(doc.keywords, { taxonomy, keywordMode });
    docKeywords.set(doc.id, kws);
    for (const kw of kws) {
      if (!kwDocs.has(kw)) kwDocs.set(kw, []);
      kwDocs.get(kw).push(doc);
      if (!kwCats.has(kw)) kwCats.set(kw, new Map());
      const cm = kwCats.get(kw);
      cm.set(cat, (cm.get(cat) || 0) + 1);
      if (dstr) {
        if (!kwDates.has(kw)) kwDates.set(kw, []);
        kwDates.get(kw).push(dstr);
      }
    }
    for (let i = 0; i < kws.length; i += 1) {
      for (let j = i + 1; j < kws.length; j += 1) {
        const [a, b] = kws[i] < kws[j] ? [kws[i], kws[j]] : [kws[j], kws[i]];
        const key = `${a}__${b}`;
        if (!pairDocs.has(key)) pairDocs.set(key, { source: a, target: b, docs: [] });
        pairDocs.get(key).docs.push(doc);
      }
    }
  }

  // 5대 정책 패싯 집계
  const facetDocSets = new Map(Object.keys(STATIC_FACET_META).map((f) => [f, new Set()]));
  const facetKwCounts = new Map(Object.keys(STATIC_FACET_META).map((f) => [f, 0]));
  const kwFacetMap = new Map();
  for (const [kw, list] of kwDocs.entries()) {
    const f = resolveStaticFacet(kw, taxonomy);
    kwFacetMap.set(kw, f);
    facetKwCounts.set(f, (facetKwCounts.get(f) || 0) + 1);
    const dset = facetDocSets.get(f);
    if (dset) list.forEach((d) => dset.add(d.id));
  }
  const facetDistribution = Object.entries(STATIC_FACET_META)
    .map(([id, label]) => ({
      id,
      label,
      doc_count: facetDocSets.get(id)?.size || 0,
      count: facetDocSets.get(id)?.size || 0,
      keyword_count: facetKwCounts.get(id) || 0,
    }))
    .sort((a, b) => b.count - a.count);

  const effectiveTopN = Math.max(8, Math.min(topN, 200));
  const sortedKws = [...kwDocs.entries()]
    .filter(([kw]) => !activeFacet || kwFacetMap.get(kw) === activeFacet)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, effectiveTopN);
  const selectedSet = new Set(sortedKws.map(([k]) => k));
  const nodeCounts = new Map(sortedKws.map(([k, list]) => [k, list.length]));
  const nodeDomCats = new Map(
    sortedKws.map(([kw]) => [
      kw,
      [...(kwCats.get(kw)?.entries() || [])].sort((a, b) => b[1] - a[1])[0]?.[0] || '초중등교육',
    ])
  );
  const maxCount = Math.max(sortedKws[0]?.[1]?.length || 1, 1);

  const rawEdges = [];
  for (const item of pairDocs.values()) {
    if (!selectedSet.has(item.source) || !selectedSet.has(item.target)) continue;
    rawEdges.push(item);
  }
  let appliedMinEdge = minEdge;
  if (totalDocs < 20 && appliedMinEdge > 1) {
    appliedMinEdge = 1;
  }
  let edgesFiltered = rawEdges.filter((e) => e.docs.length >= appliedMinEdge);
  if (edgesFiltered.length < 6 && appliedMinEdge > 1) {
    appliedMinEdge = 1;
    edgesFiltered = rawEdges.filter((e) => e.docs.length >= 1);
  }

  const effectiveMaxEdges = Math.min(380, Math.max(120, effectiveTopN * 3));
  const edges = edgesFiltered
    .map((e) => {
      const w = e.docs.length;
      const unionSize = (nodeCounts.get(e.source) || 0) + (nodeCounts.get(e.target) || 0) - w;
      const jaccard = unionSize > 0 ? Number((w / unionSize).toFixed(3)) : 0;
      const dates = e.docs
        .map((d) => (parseValidPublishedMs(d.published_at, nowMs) > 0 ? toDateStr(d.published_at) : ''))
        .filter(Boolean)
        .sort();
      return {
        id: `${e.source}__${e.target}`,
        source: e.source,
        target: e.target,
        weight: w,
        strength: jaccard,
        first_seen: dates[0] || '',
        last_seen: dates[dates.length - 1] || '',
        doc_ids: e.docs.slice(0, 25).map((d) => d.id),
        sample_docs: e.docs.slice(0, 5).map(summarizeDocRef),
        top_docs: e.docs.slice(0, 5).map(summarizeDocRef),
      };
    })
    .sort((a, b) => b.weight - a.weight || b.strength - a.strength || a.source.localeCompare(b.source))
    .slice(0, effectiveMaxEdges);

  // 한·영 교차 언어 온톨로지 브리지 엣지 자동 보강
  const existingEdgeKeys = new Set();
  for (const e of edges) {
    existingEdgeKeys.add(`${e.source}__${e.target}`);
    existingEdgeKeys.add(`${e.target}__${e.source}`);
  }
  for (const [enTerm, koTerm] of Object.entries(CROSS_LINGUAL_EQUIVALENTS_STATIC)) {
    if (selectedSet.has(enTerm) && selectedSet.has(koTerm) && !existingEdgeKeys.has(`${enTerm}__${koTerm}`)) {
      const enDocs = kwDocs.get(enTerm) || [];
      const koDocs = kwDocs.get(koTerm) || [];
      const combined = [...enDocs.slice(0, 10), ...koDocs.slice(0, 10)].slice(0, 20);
      const dates = [...(kwDates.get(enTerm) || []), ...(kwDates.get(koTerm) || [])].filter(Boolean).sort();
      edges.push({
        id: `${enTerm}__${koTerm}`,
        source: enTerm,
        target: koTerm,
        weight: Math.max(1, Math.min(nodeCounts.get(enTerm) || 1, nodeCounts.get(koTerm) || 1)),
        strength: 0.65,
        first_seen: dates[0] || '',
        last_seen: dates[dates.length - 1] || '',
        doc_ids: combined.map((d) => d.id),
        sample_docs: combined.slice(0, 5).map(summarizeDocRef),
        top_docs: combined.slice(0, 5).map(summarizeDocRef),
        edge_type: 'cross_lingual',
      });
      existingEdgeKeys.add(`${enTerm}__${koTerm}`);
      existingEdgeKeys.add(`${koTerm}__${enTerm}`);
    }
  }

  const adj = new Map();
  const weightedDeg = new Map();
  for (const kw of selectedSet) {
    adj.set(kw, []);
    weightedDeg.set(kw, 0);
  }
  for (const e of edges) {
    adj.get(e.source)?.push({ keyword: e.target, weight: e.weight });
    adj.get(e.target)?.push({ keyword: e.source, weight: e.weight });
    weightedDeg.set(e.source, (weightedDeg.get(e.source) || 0) + e.weight);
    weightedDeg.set(e.target, (weightedDeg.get(e.target) || 0) + e.weight);
  }
  const maxWdeg = Math.max(...weightedDeg.values(), 1);

  const nodeIdList = sortedKws.map(([kw]) => kw);
  const rawClusterMap = detectCommunitiesStatic(nodeIdList, edges, nodeCounts, nodeDomCats, 6);

  const nodes = sortedKws.map(([kw, kdocs]) => {
    const count = kdocs.length;
    const share = Number(((count / totalDocs) * 100).toFixed(1));
    const weight = Number((count / maxCount).toFixed(3));
    const tfidf = Number((count * (1 + Math.log((totalDocs + 1) / (count + 1)))).toFixed(2));
    const neighbors = (adj.get(kw) || []).sort((a, b) => b.weight - a.weight || a.keyword.localeCompare(b.keyword));
    const degree = neighbors.length;
    const centrality = Number((((weightedDeg.get(kw) || 0) / maxWdeg) * 100).toFixed(1));
    const topCat = nodeDomCats.get(kw) || '초중등교육';
    const cluster = rawClusterMap.get(kw) ?? 0;

    let recentCount = 0;
    let r7 = 0;
    let b28 = 0;
    const dayBuckets = [0, 0, 0, 0, 0, 0, 0];
    for (const d of kdocs) {
      const t = parseValidPublishedMs(d.published_at, nowMs);
      if (t <= 0) continue;
      if (t >= recent14dCutoff) recentCount += 1;
      if (t >= recent7dCutoff) r7 += 1;
      else if (t >= baseline35dCutoff && t < recent7dCutoff) b28 += 1;
      const ageDays = Math.max(0, Math.floor((anchorMs - t) / (86400 * 1000)));
      if (ageDays < 28) {
        const bIdx = 6 - Math.min(6, Math.floor(ageDays / 4));
        dayBuckets[bIdx] += 1;
      }
    }

    const baselineWeekly = Number((b28 / 4).toFixed(2));
    let wowPct = 0;
    let burstZ = 0;
    let momentum = 'steady';
    if (b28 === 0 && r7 >= 2) {
      wowPct = 100 * r7;
      burstZ = Number(Math.min(5, r7 * 1.1).toFixed(2));
      momentum = 'new';
    } else if (baselineWeekly > 0) {
      wowPct = Number((((r7 - baselineWeekly) / baselineWeekly) * 100).toFixed(1));
      burstZ = Number(((r7 - baselineWeekly) / Math.sqrt(baselineWeekly + 0.5)).toFixed(2));
      if (r7 >= 2 && (burstZ >= 0.9 || wowPct >= 50)) {
        momentum = 'emerging';
      } else if (wowPct <= -40) {
        momentum = 'cooling';
      }
    }

    const dates = [...(kwDates.get(kw) || [])].sort();
    const facetKey = kwFacetMap.get(kw) || 'issue';
    const facetLabel = STATIC_FACET_META[facetKey] || '핵심 정책';
    return {
      id: kw,
      label: kw,
      count,
      share,
      weight,
      tfidf,
      degree,
      centrality,
      cluster,
      category: topCat,
      facet: facetKey,
      facet_label: facetLabel,
      recent_count: recentCount,
      recent_7d: r7,
      baseline_weekly: baselineWeekly,
      wow_pct: wowPct,
      burst_z: burstZ,
      momentum,
      sparkline: dayBuckets,
      cross_lingual_pair: CROSS_LINGUAL_EQUIVALENTS_STATIC[kw] || null,
      first_seen: dates[0] || '',
      last_seen: dates[dates.length - 1] || '',
      bridge_score: 0,
      is_bridge: false,
      related: neighbors.slice(0, 6),
      doc_ids: kdocs.slice(0, 40).map((d) => d.id),
      top_docs: kdocs.slice(0, 8).map(summarizeDocRef),
    };
  });

  // 클러스터 규모 순 ID 재정렬 (0, 1, 2, ...)
  const clusterGroups = new Map();
  for (const n of nodes) {
    if (!clusterGroups.has(n.cluster)) clusterGroups.set(n.cluster, []);
    clusterGroups.get(n.cluster).push(n);
  }
  const rawClusters = [...clusterGroups.entries()]
    .map(([oldCid, cnodes]) => {
      const sortedMembers = [...cnodes].sort(
        (a, b) => b.centrality - a.centrality || b.count - a.count || a.label.localeCompare(b.label)
      );
      const docSet = new Set();
      const topDocList = [];
      for (const n of sortedMembers) {
        for (const id of n.doc_ids) docSet.add(id);
        for (const td of n.top_docs) {
          if (!topDocList.some((x) => x.id === td.id)) topDocList.push(td);
        }
      }
      return {
        old_id: oldCid,
        name: sortedMembers.slice(0, 3).map((n) => n.label).join(' · '),
        keywords: sortedMembers.map((n) => n.label),
        keyword_count: sortedMembers.length,
        doc_count: docSet.size,
        top_docs: topDocList.slice(0, 5),
      };
    })
    .sort((a, b) => b.doc_count - a.doc_count || b.keyword_count - a.keyword_count || a.name.localeCompare(b.name));

  const clusterRemap = new Map(rawClusters.map((c, idx) => [c.old_id, idx]));
  const clusters = rawClusters.map((c, idx) => ({
    id: idx,
    name: c.name,
    color_index: idx,
    keywords: c.keywords,
    keyword_count: c.keyword_count,
    doc_count: c.doc_count,
    top_docs: c.top_docs,
  }));

  const nodeClusterById = new Map();
  for (const n of nodes) {
    n.cluster = clusterRemap.get(n.cluster) ?? 0;
    nodeClusterById.set(n.id, n.cluster);
  }

  // 타 클러스터 교량(Bridge) 점수 산정
  const crossW = new Map();
  const totalW = new Map();
  for (const e of edges) {
    const ew = Number(e.weight || 1);
    totalW.set(e.source, (totalW.get(e.source) || 0) + ew);
    totalW.set(e.target, (totalW.get(e.target) || 0) + ew);
    if (nodeClusterById.get(e.source) !== nodeClusterById.get(e.target)) {
      crossW.set(e.source, (crossW.get(e.source) || 0) + ew);
      crossW.set(e.target, (crossW.get(e.target) || 0) + ew);
    }
  }
  for (const n of nodes) {
    const tw = totalW.get(n.id) || 0;
    const ratio = tw > 0 ? (crossW.get(n.id) || 0) / tw : 0;
    n.bridge_score = Number((ratio * 100).toFixed(1));
    n.is_bridge = n.degree >= 2 && ratio >= 0.35;
  }

  const wordcloud = nodes.map((n) => ({
    text: n.label,
    count: n.count,
    share: n.share,
    weight: n.weight,
    tfidf: n.tfidf,
    centrality: n.centrality,
    cluster: n.cluster,
    category: n.category,
    facet: n.facet,
    facet_label: n.facet_label,
    recent_count: n.recent_count,
    momentum: n.momentum,
    burst_z: n.burst_z,
    related: n.related.slice(0, 4),
    doc_ids: n.doc_ids,
    top_docs: n.top_docs,
  }));

  const docNodes = [];
  const docEdges = [];
  if (includeDocs) {
    const scoredDocs = docs
      .map((d) => {
        const matched = (docKeywords.get(d.id) || []).filter((k) => selectedSet.has(k));
        const distinctClusters = new Set(matched.map((k) => nodeClusterById.get(k) ?? 0)).size;
        const impactBonus = d.impact_level === 'HIGH' ? 2 : 0;
        const score = matched.length * 2 + distinctClusters * 3 + impactBonus;
        return { doc: d, matched, score };
      })
      .filter((x) => x.matched.length > 0)
      .sort((a, b) => b.score - a.score || b.matched.length - a.matched.length)
      .slice(0, 75);

    for (const { doc, matched } of scoredDocs) {
      const validMs = parseValidPublishedMs(doc.published_at, nowMs);
      const pubDate = validMs > 0 ? toDateStr(doc.published_at) : toDateStr(doc.published_at);
      const rawTitle = doc.translated_title || doc.title || '';
      const shortTitle = rawTitle.length > 22 ? `${rawTitle.slice(0, 22)}…` : rawTitle;
      const docNodeId = `doc:${doc.id}`;
      const domCluster = nodeClusterById.get(matched[0]) ?? 0;
      docNodes.push({
        id: docNodeId,
        doc_id: doc.id,
        label: shortTitle,
        full_title: rawTitle,
        source_name: doc.source_name,
        region: doc.region || '기타',
        category: doc.category || '초중등교육',
        impact_level: doc.impact_level || 'MEDIUM',
        published_date: pubDate,
        first_seen: validMs > 0 ? pubDate : '',
        cluster: domCluster,
        degree: matched.length,
        node_type: 'document',
      });
      for (const kw of matched.slice(0, 6)) {
        docEdges.push({
          id: `${docNodeId}__${kw}`,
          source: docNodeId,
          target: kw,
          weight: 1,
          strength: 0.45,
          first_seen: validMs > 0 ? pubDate : '',
          edge_type: 'mentions',
        });
      }
    }
  }

  const catDist = [...catMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count, share: Number(((count / totalDocs) * 100).toFixed(1)) }));
  const typeDist = [...typeMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({ type, count, share: Number(((count / totalDocs) * 100).toFixed(1)) }));
  const regTop = [...regMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([region, count]) => ({ region, count, share: Number(((count / totalDocs) * 100).toFixed(1)) }));
  const timeline = [...dateMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, count]) => ({ date, count }));
  const highImpactDocs = docs
    .filter((d) => d.impact_level === 'HIGH')
    .slice(0, 8)
    .map(summarizeDocRef);

  const burstKeywords = nodes
    .filter((n) => n.recent_7d >= 2 || n.momentum === 'emerging' || n.momentum === 'new')
    .map((n) => ({
      keyword: n.label,
      category: n.category,
      count: n.count,
      recent_7d: n.recent_7d,
      baseline_weekly: n.baseline_weekly,
      wow_pct: n.wow_pct,
      burst_z: n.burst_z,
      momentum: n.momentum,
      sparkline: n.sparkline,
      doc_ids: n.doc_ids.slice(0, 8),
    }))
    .sort((a, b) => b.burst_z - a.burst_z || b.recent_7d - a.recent_7d || b.count - a.count)
    .slice(0, 8);

  const topCat = catDist[0];
  const topKw = nodes[0];
  const topEdge = edges[0];
  const headline = topKw
    ? `총 ${totalDocs}건 중 '${topCat?.name || '전체'}' 분야(${topCat?.share || 0}%)와 정책 핵심어 '${topKw.label}'(${topKw.count}건)가 가장 활발합니다.`
    : `총 ${totalDocs}건의 정책 문서가 분석되었습니다.`;

  const signals = [];
  if (topKw) {
    signals.push({
      id: 'top-keyword',
      type: 'dominant',
      badge: '핵심 정책어',
      title: `'${topKw.label}' 최다 출현 (${topKw.count}건)`,
      summary: `전체 분석 문서의 ${topKw.share}%에서 등장하며 ${topKw.degree}개 정책 키워드와 연결되어 있습니다.`,
      metric: `${topKw.count}건`,
      related_keywords: [topKw.label, ...topKw.related.slice(0, 3).map((r) => r.keyword)],
      doc_ids: topKw.doc_ids.slice(0, 6),
    });
  }
  if (topEdge) {
    signals.push({
      id: 'top-pair',
      type: 'hub',
      badge: '동시 출현',
      title: `${topEdge.source} ↔ ${topEdge.target}`,
      summary: `두 주제가 ${topEdge.weight}건의 문서에서 함께 다뤄지며 정책 연계 흐름을 보입니다.`,
      metric: `${topEdge.weight}건`,
      related_keywords: [topEdge.source, topEdge.target],
      doc_ids: topEdge.doc_ids.slice(0, 6),
    });
  }
  if (clusters[0]) {
    signals.push({
      id: 'top-cluster',
      type: 'cluster',
      badge: '주도 의제 군집',
      title: `군집 1: ${clusters[0].name}`,
      summary: `${clusters[0].keyword_count}개 키워드가 하나의 정책 의제군으로 묶이며 총 ${clusters[0].doc_count}건의 자료가 연결됩니다.`,
      metric: `${clusters[0].doc_count}건`,
      related_keywords: clusters[0].keywords.slice(0, 4),
      doc_ids: clusters[0].top_docs.map((d) => d.id),
    });
  }
  if (highImpactCount > 0 && highImpactDocs[0]) {
    signals.push({
      id: 'top-impact',
      type: 'impact',
      badge: '중점과제 포착',
      title: `파급력 '상(HIGH)' 중점 정책 ${highImpactCount}건`,
      summary: `[${highImpactDocs[0].source_name}] '${highImpactDocs[0].title}' 등 주요 제도·예산 과제가 감지되었습니다.`,
      metric: `${highImpactCount}건`,
      related_keywords: [],
      doc_ids: highImpactDocs.map((d) => d.id),
    });
  }

  const maxPossibleEdges = nodes.length > 1 ? (nodes.length * (nodes.length - 1)) / 2 : 1;
  const density = Number((edges.length / maxPossibleEdges).toFixed(3));

  return {
    total_docs: totalDocs,
    korean_count: koreanCount,
    global_count: globalCount,
    high_impact_count: highImpactCount,
    unique_keyword_count: kwDocs.size,
    keyword_mode: keywordMode,
    active_facet: activeFacet,
    facet_distribution: facetDistribution,
    headline,
    signals,
    wordcloud,
    network: {
      nodes,
      edges,
      clusters,
      doc_nodes: docNodes,
      doc_edges: docEdges,
      min_edge_applied: appliedMinEdge,
      density,
    },
    category_distribution: catDist,
    doc_type_distribution: typeDist,
    regional_top: regTop,
    timeline,
    high_impact_docs: highImpactDocs,
    burst_keywords: burstKeywords,
    generated_at: nowIso,
  };
}

function normalizeRegionStatic(reg) {
  const s = String(reg || '').trim();
  if (!s || s.startsWith('해외') || s.startsWith('국제기구')) return null;
  if (s.includes('광주') || s.includes('전남')) return '광주·전남';
  if (s.includes('전국') || s.includes('중앙')) return '전국/중앙';
  for (const r of REGION_ORDER_STATIC) {
    if (r !== '전국/중앙' && r !== '광주·전남' && s.startsWith(r)) return r;
  }
  return null;
}

function getDocDomainsStatic(doc) {
  const out = [];
  if (doc.category && SUBSTANTIVE_CATEGORIES_STATIC.includes(doc.category)) out.push(doc.category);
  if (doc.secondary_categories) {
    for (const part of String(doc.secondary_categories).split(',')) {
      const c = part.trim();
      if (SUBSTANTIVE_CATEGORIES_STATIC.includes(c) && !out.includes(c)) out.push(c);
    }
  }
  return out;
}

function buildStaticRegionalCompare(allDocs, selectedRegions, keyword, daysAgo) {
  let docs = allDocs;
  if (daysAgo > 0) {
    const nowMs = Date.now();
    const cutoff = computeSafeAnchorMs(allDocs, nowMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => {
      const t = parseValidPublishedMs(d.published_at, nowMs);
      return t > 0 && t >= cutoff;
    });
  }
  const kwFilter = (keyword || '').trim().toLowerCase();
  if (kwFilter) {
    docs = docs.filter((d) =>
      [d.title, d.translated_title, d.keywords, d.content].filter(Boolean).join(' ').toLowerCase().includes(kwFilter)
    );
  }
  const regionDocs = new Map();
  REGION_ORDER_STATIC.forEach((r) => regionDocs.set(r, []));
  for (const d of docs) {
    const r = normalizeRegionStatic(d.region);
    if (r) regionDocs.get(r).push(d);
  }
  let maxCell = 1;
  const heatmap = REGION_ORDER_STATIC.map((r) => {
    const rdocs = regionDocs.get(r) || [];
    const counts = new Map(SUBSTANTIVE_CATEGORIES_STATIC.map((dom) => [dom, 0]));
    for (const d of rdocs) {
      for (const dom of getDocDomainsStatic(d)) {
        const next = (counts.get(dom) || 0) + 1;
        counts.set(dom, next);
        if (next > maxCell) maxCell = next;
      }
    }
    return {
      region: r,
      total: rdocs.length,
      cells: SUBSTANTIVE_CATEGORIES_STATIC.map((dom) => ({ domain: dom, count: counts.get(dom) || 0 })),
    };
  });

  const activeTargets =
    selectedRegions.length > 0
      ? selectedRegions.filter((r) => REGION_ORDER_STATIC.includes(r)).slice(0, 4)
      : ['서울', '경기', '부산', '경북'];

  const sideBySide = activeTargets.map((r) => {
    const rdocs = regionDocs.get(r) || [];
    const kwCounts = new Map();
    for (const d of rdocs) {
      for (const kw of splitKeywords(d.keywords)) kwCounts.set(kw, (kwCounts.get(kw) || 0) + 1);
    }
    return {
      region: r,
      total_count: rdocs.length,
      high_impact_count: rdocs.filter((d) => d.impact_level === 'HIGH').length,
      top_keywords: [...kwCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([k, count]) => ({ keyword: k, count })),
      latest_docs: rdocs.slice(0, 6).map(summarizeDocRef),
    };
  });

  return {
    domains: SUBSTANTIVE_CATEGORIES_STATIC,
    heatmap,
    max_cell: maxCell,
    side_by_side: sideBySide,
  };
}

function buildStaticGlobalCompare(allDocs, domain, daysAgo) {
  let docs = allDocs;
  if (daysAgo > 0) {
    const nowMs = Date.now();
    const cutoff = computeSafeAnchorMs(allDocs, nowMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => {
      const t = parseValidPublishedMs(d.published_at, nowMs);
      return t > 0 && t >= cutoff;
    });
  }
  const domestic = docs.filter((d) => d.lang === 'ko' && !(d.region || '').startsWith('해외') && !(d.region || '').startsWith('국제기구'));
  const international = docs.filter((d) => d.lang !== 'ko' || (d.region || '').startsWith('해외') || (d.region || '').startsWith('국제기구'));

  const domainOverview = SUBSTANTIVE_CATEGORIES_STATIC.map((dom) => ({
    domain: dom,
    domestic_count: domestic.filter((d) => getDocDomainsStatic(d).includes(dom)).length,
    global_count: international.filter((d) => getDocDomainsStatic(d).includes(dom)).length,
  }));

  const activeDomain =
    domain && SUBSTANTIVE_CATEGORIES_STATIC.includes(domain) ? domain : SUBSTANTIVE_CATEGORIES_STATIC[1];

  const domFiltered = domestic.filter((d) => getDocDomainsStatic(d).includes(activeDomain));
  const intlFiltered = international.filter((d) => getDocDomainsStatic(d).includes(activeDomain));

  const kwTop = (list) => {
    const m = new Map();
    for (const d of list) {
      for (const kw of splitKeywords(d.keywords)) m.set(kw, (m.get(kw) || 0) + 1);
    }
    return [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([keyword, count]) => ({ keyword, count }));
  };

  const countryMap = new Map();
  for (const d of intlFiltered) {
    const r = d.region || '해외/국제';
    countryMap.set(r, (countryMap.get(r) || 0) + 1);
  }

  const sharedConcepts = CROSS_LINGUAL_CONCEPTS_STATIC.map((c) => {
    const dCnt = domestic.filter((d) => {
      const hay = `${d.title || ''} ${d.keywords || ''}`.toLowerCase();
      return c.ko.some((k) => hay.includes(k.toLowerCase()));
    }).length;
    const iCnt = international.filter((d) => {
      const hay = `${d.title || ''} ${d.keywords || ''}`.toLowerCase();
      return c.en.some((k) => hay.includes(k.toLowerCase()));
    }).length;
    return {
      domestic_term: c.domestic_term,
      global_term: c.global_term,
      domestic_count: dCnt,
      global_count: iCnt,
    };
  }).filter((c) => c.domestic_count + c.global_count > 0);

  return {
    active_domain: activeDomain,
    domain_overview: domainOverview,
    domestic: {
      count: domFiltered.length,
      top_keywords: kwTop(domFiltered),
      highlights: domFiltered.slice(0, 8).map(summarizeDocRef),
    },
    global: {
      count: intlFiltered.length,
      top_keywords: kwTop(intlFiltered),
      countries: [...countryMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([region, count]) => ({ region, count })),
      highlights: intlFiltered.slice(0, 8).map(summarizeDocRef),
    },
    shared_concepts: sharedConcepts,
  };
}

function buildStaticLifecycle(allDocs, keyword, category, daysAgo) {
  let docs = allDocs;
  if (daysAgo > 0) {
    const nowMs = Date.now();
    const cutoff = computeSafeAnchorMs(allDocs, nowMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => {
      const t = parseValidPublishedMs(d.published_at, nowMs);
      return t > 0 && t >= cutoff;
    });
  }
  if (category && category !== '전체') {
    docs = docs.filter((d) => d.category === category);
  }
  const kw = (keyword || '').trim().toLowerCase();
  if (kw) {
    docs = docs.filter((d) =>
      [d.title, d.translated_title, d.keywords, d.content].filter(Boolean).join(' ').toLowerCase().includes(kw)
    );
  }
  const laneDefs = [
    { id: 'academic', step: 1, label: '학술·선행연구' },
    { id: 'research', step: 2, label: '국책연구' },
    { id: 'legislation', step: 3, label: '입법·법령' },
    { id: 'press', step: 4, label: '중앙·시도 발표' },
    { id: 'media', step: 5, label: '교육언론 반응' },
  ];
  const buckets = new Map(laneDefs.map((l) => [l.id, []]));
  const sorted = [...docs].sort((a, b) => parseDateMs(b.published_at) - parseDateMs(a.published_at));
  for (const d of sorted) {
    const dt = d.doc_type || 'press';
    const key = buckets.has(dt) ? dt : 'press';
    buckets.get(key).push(d);
  }
  const lanes = laneDefs.map((l) => {
    const list = buckets.get(l.id) || [];
    const dates = list.map((d) => toDateStr(d.published_at)).filter(Boolean).sort();
    return {
      ...l,
      count: list.length,
      first_date: dates[0] || null,
      last_date: dates[dates.length - 1] || null,
      docs: list.slice(0, 10).map(summarizeDocRef),
    };
  });
  return {
    keyword: keyword || null,
    category: category || '전체',
    total_matched: docs.length,
    lanes,
  };
}

function findStaticRelated(allDocs, targetDoc, topK = 5) {
  const targetKws = new Set(splitKeywords(targetDoc.keywords));
  const scored = [];
  for (const d of allDocs) {
    if (d.id === targetDoc.id) continue;
    const dKws = splitKeywords(d.keywords);
    const shared = dKws.filter((k) => targetKws.has(k));
    const unionSize = new Set([...targetKws, ...dKws]).size || 1;
    let score = shared.length / unionSize;
    if (d.category && d.category === targetDoc.category) score += 0.15;
    if (d.region && d.region === targetDoc.region) score += 0.08;
    if (score > 0.1) {
      scored.push({
        ...summarizeDocRef(d),
        similarity: Number(Math.min(0.99, score).toFixed(2)),
        shared_keywords: shared.slice(0, 4),
      });
    }
  }
  scored.sort((a, b) => b.similarity - a.similarity || parseDateMs(b.published_at) - parseDateMs(a.published_at));
  return { doc_id: targetDoc.id, related: scored.slice(0, topK) };
}

function buildStaticCalendar(allDocs) {
  const events = [];
  let deadlineCount = 0;
  for (const d of allDocs) {
    if (d.deadline_date) {
      deadlineCount += 1;
      events.push({
        doc_id: d.id,
        date: d.deadline_date,
        kind: 'deadline',
        label: '시행·마감',
        title: d.translated_title || d.title,
        source_name: d.source_name,
        region: d.region,
        category: d.category,
        budget_text: d.budget_text || null,
      });
    } else if (d.doc_type === 'legislation' && d.published_at) {
      events.push({
        doc_id: d.id,
        date: toDateStr(d.published_at),
        kind: 'legislation',
        label: '입법·법령',
        title: d.translated_title || d.title,
        source_name: d.source_name,
        region: d.region,
        category: d.category,
        budget_text: d.budget_text || null,
      });
    } else if (d.impact_level === 'HIGH' && d.published_at) {
      events.push({
        doc_id: d.id,
        date: toDateStr(d.published_at),
        kind: 'milestone',
        label: '주요 발표',
        title: d.translated_title || d.title,
        source_name: d.source_name,
        region: d.region,
        category: d.category,
        budget_text: d.budget_text || null,
      });
    }
  }
  events.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { deadline_count: deadlineCount, total: events.length, events: events.slice(0, 60) };
}

const STATIC_REPORT_TEMPLATES = {
  executive: {
    label: '종합 정책 동향 보고서',
    defaultSections: ['summary', 'keywords', 'distribution', 'briefs', 'deadlines_budgets', 'domestic_list', 'global_list'],
  },
  issue_deep_dive: {
    label: '특정 정책 의제 심층 분석',
    defaultSections: ['summary', 'lifecycle', 'briefs', 'deadlines_budgets', 'keywords', 'domestic_list', 'global_list'],
  },
  comparative: {
    label: '시도·국내외 비교 벤치마킹',
    defaultSections: ['summary', 'regional_compare', 'global_compare', 'keywords', 'briefs', 'domestic_list', 'global_list'],
  },
  one_page_brief: {
    label: '원페이지 핵심 브리핑',
    defaultSections: ['summary', 'briefs', 'deadlines_budgets', 'keywords'],
  },
  workspace_review: {
    label: '보관함·실무 검토 종합 보고서',
    defaultSections: ['summary', 'workspace_memos', 'briefs', 'deadlines_budgets', 'keywords'],
  },
};

const STATIC_ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ'];

function extractStaticExcerpt(doc, maxChars = 220) {
  const src = doc.summary_3lines || doc.translated_content || doc.content || doc.attachment_text || '';
  const cleaned = String(src)
    .split('\n')
    .map((l) => l.replace(/^[\s•\-*·0-9.)]+/, '').trim())
    .filter((l) => l.length >= 10 && !l.includes('관련 보도자료입니다') && !l.includes('자세한 내용은 원문'))
    .slice(0, 2)
    .join(' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars - 1).trim()}…` : cleaned;
}

function generateStaticReport(allDocs, opts = {}, taxonomy = null) {
  const {
    theme = '전체 종합',
    template = 'executive',
    keyword = '',
    daysAgo = 0,
    dateFrom = null,
    dateTo = null,
    docType = null,
    region = null,
    schoolLevel = null,
    impactLevel = null,
    collectionId = null,
    sections = null,
    explicitDocIds = null,
    keywordMode = 'policy',
  } = opts;

  const tpl = STATIC_REPORT_TEMPLATES[template] || STATIC_REPORT_TEMPLATES.executive;
  const tplId = STATIC_REPORT_TEMPLATES[template] ? template : 'executive';
  const isCompact = tplId === 'one_page_brief';

  const savedBms = readJsonStorage(STATIC_WS_BOOKMARKS_KEY, []);
  const savedCols = readJsonStorage(STATIC_WS_COLLECTIONS_KEY, DEFAULT_STATIC_COLLECTIONS);
  const colNameMap = new Map(savedCols.map((c) => [Number(c.id), c.name]));
  const memoMap = new Map(
    savedBms.map((b) => [
      Number(b.id),
      {
        status: b.workspace?.status || 'reviewing',
        memo: b.workspace?.memo || '',
        tags: b.workspace?.tags || '',
        collection_name: colNameMap.get(Number(b.workspace?.collection_id || 1)) || '기본 보관함',
      },
    ])
  );

  let targetIds = Array.isArray(explicitDocIds) && explicitDocIds.length > 0 ? explicitDocIds : null;
  if (!targetIds && collectionId) {
    targetIds = savedBms
      .filter((b) => Number(b.workspace?.collection_id || 1) === Number(collectionId))
      .map((b) => Number(b.id));
  } else if (!targetIds && tplId === 'workspace_review' && savedBms.length > 0) {
    targetIds = savedBms.map((b) => Number(b.id));
  }

  const hasExplicitFilter = Boolean(
    targetIds ||
      collectionId ||
      (theme && theme !== '전체 종합') ||
      (keyword && keyword.trim()) ||
      (docType && docType !== '전체') ||
      (region && region !== '전체') ||
      (schoolLevel && schoolLevel !== '전체') ||
      (impactLevel && impactLevel !== '전체') ||
      dateFrom ||
      dateTo
  );

  let docs = allDocs;
  if (targetIds) {
    const idSet = new Set(targetIds);
    docs = allDocs.filter((d) => idSet.has(d.id));
  } else {
    if (docType && docType !== '전체') {
      docs = docs.filter((d) => (d.doc_type || 'press') === docType);
    }
    if (region && region !== '전체') {
      if (region === '해외') {
        docs = docs.filter((d) => (d.region || '').startsWith('해외') || (d.region || '').startsWith('국제기구'));
      } else {
        docs = docs.filter((d) => (d.region || '').includes(region));
      }
    }
    if (schoolLevel && schoolLevel !== '전체') {
      docs = docs.filter((d) => d.school_level === schoolLevel);
    }
    if (impactLevel && impactLevel !== '전체') {
      docs = docs.filter((d) => (d.impact_level || 'MEDIUM').toUpperCase() === impactLevel.toUpperCase());
    }
    if (dateFrom) {
      docs = docs.filter((d) => toDateStr(d.published_at) >= dateFrom);
    }
    if (dateTo) {
      docs = docs.filter((d) => {
        const ds = toDateStr(d.published_at);
        return ds && ds <= dateTo;
      });
    }
    if (!dateFrom && !dateTo && daysAgo > 0) {
      const nowMs = Date.now();
      const cutoff = computeSafeAnchorMs(docs, nowMs) - daysAgo * 86400 * 1000;
      docs = docs.filter((d) => {
        const t = parseValidPublishedMs(d.published_at, nowMs);
        return t > 0 && t >= cutoff;
      });
    }
    if (keyword && keyword.trim()) {
      const kwLow = keyword.trim().toLowerCase();
      docs = docs.filter((d) =>
        [d.title, d.translated_title, d.content, d.attachment_text, d.keywords]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(kwLow)
      );
    }
    if (theme && theme !== '전체 종합') {
      const q = theme.toLowerCase();
      docs = docs.filter((d) =>
        [d.category, d.secondary_categories, d.title, d.keywords].some((f) => f && String(f).toLowerCase().includes(q))
      );
    }
    docs = docs.slice(0, 150);
    if (docs.length === 0 && !hasExplicitFilter) {
      docs = allDocs.slice(0, 100);
    }
  }

  if (docs.length === 0) {
    return null;
  }

  const activeSections =
    Array.isArray(sections) && sections.length > 0 ? sections : tpl.defaultSections;

  const landscape = computeClientInsights(docs, 35, 2, false, { keywordMode, taxonomy });
  const todayIso = new Date().toISOString().slice(0, 10);
  const [y, m, d] = todayIso.split('-');
  const todayKr = `${y}년 ${m}월 ${d}일`;

  const suffixes = [];
  if (collectionId) suffixes.push(`보관함:${colNameMap.get(Number(collectionId)) || collectionId}`);
  else if (targetIds) suffixes.push(`선택 ${docs.length}건`);
  if (keyword && keyword.trim()) suffixes.push(`#${keyword.trim()}`);
  if (region && region !== '전체') suffixes.push(region);
  if (docType && docType !== '전체') suffixes.push(DOC_TYPE_LABELS[docType] || docType);
  if (schoolLevel && schoolLevel !== '전체') suffixes.push(schoolLevel);
  if (impactLevel && impactLevel !== '전체') suffixes.push(`영향도 ${impactLevel}`);
  if (dateFrom || dateTo) suffixes.push(`${dateFrom || '~'}~${dateTo || '현재'}`);
  else if (daysAgo > 0) suffixes.push(`최근 ${daysAgo}일`);
  const scopeSuffix = suffixes.length > 0 ? ` · ${suffixes.join(' / ')}` : '';
  const themeLabel = `${theme || '전체 종합'}${scopeSuffix}`;

  const domesticDocs = [];
  const intlDocs = [];
  const budgetDocs = [];
  const deadlineDocs = [];
  let fulltextCount = 0;

  for (const doc of docs) {
    const reg = doc.region || '기타';
    const isFull =
      doc.content_status === 'full' ||
      doc.attachment_parse_status === 'parsed' ||
      String(doc.content || '').length >= 450;
    if (isFull) fulltextCount += 1;
    if (doc.budget_text) budgetDocs.push(doc);
    if (doc.deadline_date) deadlineDocs.push(doc);
    if (reg.startsWith('해외') || reg.startsWith('국제기구') || doc.lang !== 'ko') intlDocs.push(doc);
    else domesticDocs.push(doc);
  }

  const fulltextPct = Number(((fulltextCount / docs.length) * 100).toFixed(1));
  const typeSummary = landscape.doc_type_distribution
    .map((t) => `${DOC_TYPE_LABELS[t.type] || t.type} ${t.count}건`)
    .join(' · ');

  const parts = [
    `# 교육정책 동향 보고서 — ${themeLabel} (${todayKr})`,
    '',
    `> **보고서 유형**: ${tpl.label}  `,
    `> **핵심 요약**: ${landscape.headline}  `,
    `> **분석 범위**: 총 **${docs.length}건** (국내 ${domesticDocs.length}건 · 국외 ${intlDocs.length}건 · 원문/첨부 전문 확보 ${fulltextCount}건(${fulltextPct}%) / ${typeSummary})`,
    '',
    '---',
  ];

  let secIdx = 0;
  const nextHeading = (txt) => {
    const rom = STATIC_ROMAN[secIdx] || String(secIdx + 1);
    secIdx += 1;
    return `## ${rom}. ${txt}`;
  };

  const docBullet = (doc) => {
    const title = doc.translated_title || doc.title;
    const reg = doc.region || '기타';
    const dtStr = toDateStr(doc.published_at);
    const link = doc.canonical_url || doc.url || '';
    const budgetTag = doc.budget_text ? ` · 예산 ${doc.budget_text}` : '';
    const idTag = doc.id ? ` \`[#${doc.id}]\`` : '';
    const citeTag = link ? ` — [원문](${link})` : '';
    return `- **[${doc.source_name} · ${reg}]** ${title}${dtStr ? ` (${dtStr})` : ''}${budgetTag}${idTag}${citeTag}`;
  };

  const topNodes = landscape.network.nodes;
  const topCat = landscape.category_distribution[0] || { name: '-', count: 0, share: 0 };
  const topKw = topNodes[0] || { label: '-', count: 0 };
  const focusKw = keyword.trim() || (theme !== '전체 종합' ? theme : '');

  for (const secId of activeSections) {
    if (secId === 'summary') {
      const burstLines = (landscape.burst_keywords || [])
        .slice(0, isCompact ? 4 : 6)
        .map((b) => `- **${b.keyword}** (${b.category}): 최근 7일 **${b.recent_7d}건**`)
        .join('\n') || '- 단기 급상승 신호가 감지된 정책 키워드가 아직 충분하지 않습니다.';
      parts.push(
        '',
        nextHeading('요약 및 시그널'),
        `- **분석 규모**: 총 ${docs.length}건 (원문·첨부 전문 확보 ${fulltextCount}건)`,
        `- **가장 활발한 분야**: ${topCat.name} (${topCat.count}건, ${topCat.share}%)`,
        `- **핵심 정책 키워드**: ${topKw.label} (${topKw.count}건)`,
        `- **주요 정책 (HIGH)**: ${landscape.high_impact_count}건 · 예산 명시 ${budgetDocs.length}건 · 기한 명시 ${deadlineDocs.length}건`,
        '',
        '### 급상승 정책 의제 (최근 7일 모멘텀)',
        burstLines,
        '',
        '---'
      );
    } else if (secId === 'lifecycle') {
      const lc = buildStaticLifecycle(docs, focusKw, '전체', 0);
      const rows = lc.lanes
        .map((l) => {
          const rep = l.docs[0] ? `${String(l.docs[0].title || '').slice(0, 48)} [#${l.docs[0].id}]` : '-';
          const span = l.first_date && l.last_date ? `${l.first_date} ~ ${l.last_date}` : '-';
          return `| ${l.step}단계 | **${l.label}** | ${l.count}건 | ${span} | ${rep.replace(/\|/g, '·')} |`;
        })
        .join('\n');
      parts.push(
        '',
        nextHeading('정책 생애주기 5단계 추이'),
        '| 단계 | 정책 채널 레인 | 건수 | 보도 기간 | 대표 문서 |',
        '| :---: | :--- | :---: | :--- | :--- |',
        rows,
        '',
        '---'
      );
    } else if (secId === 'regional_compare') {
      const rc = buildStaticRegionalCompare(docs, [], focusKw, 0);
      const rows = (rc.side_by_side || [])
        .map((item) => {
          const kws = (item.top_keywords || []).slice(0, 4).map((k) => k.keyword).join(', ') || '-';
          return `| **${item.region}** | ${item.total_count}건 | ${item.high_impact_count}건 | ${kws} |`;
        })
        .join('\n') || '| 자료 없음 | 0건 | 0건 | - |';
      parts.push(
        '',
        nextHeading('전국 시도교육청 확산 · 비교'),
        '| 비교 권역 | 문서 수 | 주요 정책(HIGH) | 핵심 정책 키워드 |',
        '| :--- | :---: | :---: | :--- |',
        rows,
        '',
        '---'
      );
    } else if (secId === 'global_compare') {
      const gc = buildStaticGlobalCompare(docs, '', 0);
      const rows = (gc.domain_overview || [])
        .filter((r) => r.domestic_count + r.global_count > 0)
        .slice(0, 8)
        .map((r) => `| ${r.domain} | ${r.domestic_count}건 | ${r.global_count}건 | ${r.domestic_count + r.global_count}건 |`)
        .join('\n') || '| 자료 없음 | 0건 | 0건 | 0건 |';
      parts.push(
        '',
        nextHeading('국내 vs 해외 교육정책 대조 벤치마킹'),
        '| 실질 정책 영역 | 국내 | 해외 | 합계 |',
        '| :--- | :---: | :---: | :---: |',
        rows,
        '',
        '---'
      );
    } else if (secId === 'workspace_memos') {
      const statusLabels = { applied: '검토 완료 · 정책 반영', reviewing: '검토 진행 중', unread: '미열람 · 대기' };
      const groups = { applied: [], reviewing: [], unread: [] };
      docs.forEach((doc) => {
        const m = memoMap.get(Number(doc.id)) || { status: 'reviewing', memo: '', collection_name: '' };
        const key = groups[m.status] ? m.status : 'reviewing';
        groups[key].push({ doc, info: m });
      });
      parts.push('', nextHeading('보관함 검토 현황 및 실무자 메모'));
      for (const stKey of ['applied', 'reviewing', 'unread']) {
        if (groups[stKey].length === 0) continue;
        parts.push('', `### ${statusLabels[stKey]} (${groups[stKey].length}건)`);
        groups[stKey].forEach(({ doc, info }) => {
          parts.push(docBullet(doc));
          if (info.memo) parts.push(`  > 실무 메모: ${info.memo}`);
        });
      }
      parts.push('', '---');
    } else if (secId === 'briefs') {
      const limit = isCompact ? 5 : 8;
      const ranked = [...docs]
        .sort(
          (a, b) =>
            (b.impact_level === 'HIGH' ? 1 : 0) - (a.impact_level === 'HIGH' ? 1 : 0) ||
            Number(b.impact_score || 50) - Number(a.impact_score || 50)
        )
        .slice(0, limit);
      parts.push('', nextHeading(`주요 정책 심층 브리프 (Top ${ranked.length})`));
      ranked.forEach((doc, idx) => {
        const title = doc.translated_title || doc.title;
        const link = doc.canonical_url || doc.url || '';
        const metaBits = [
          toDateStr(doc.published_at) || '일자 미상',
          `영향도 **${doc.impact_level || 'MEDIUM'}**`,
          `학교급 ${doc.school_level || '전체'}`,
        ];
        if (doc.budget_text) metaBits.push(`예산 **${doc.budget_text}**`);
        if (doc.deadline_date) metaBits.push(`기준일 **${doc.deadline_date}**`);
        parts.push(`### ${idx + 1}. [${doc.source_name} · ${doc.region || '기타'}] ${title} \`[#${doc.id}]\``);
        parts.push(`- **메타정보**: ${metaBits.join(' · ')}${link ? ` · [원문 바로가기](${link})` : ''}`);
        const ex = extractStaticExcerpt(doc, isCompact ? 180 : 250);
        if (ex) parts.push(`> ${ex}`);
      });
      parts.push('', '---');
    } else if (secId === 'deadlines_budgets') {
      parts.push('', nextHeading('시행·마감 일정 및 예산 점검표'));
      if (deadlineDocs.length > 0) {
        const dlRows = deadlineDocs
          .slice(0, 10)
          .map((d) => `| **${d.deadline_date}** | ${d.source_name} | ${(d.translated_title || d.title || '').slice(0, 48).replace(/\|/g, '·')} \`[#${d.id}]\` | ${d.budget_text || '-'} |`)
          .join('\n');
        parts.push('### 시행 · 마감 기준일', '| 기준일 | 기관 | 정책명 | 예산 |', '| :---: | :--- | :--- | :--- |', dlRows, '');
      }
      if (budgetDocs.length > 0) {
        const bgRows = budgetDocs
          .slice(0, 10)
          .map((d) => `| **${d.budget_text}** | ${d.source_name} | ${(d.translated_title || d.title || '').slice(0, 48).replace(/\|/g, '·')} \`[#${d.id}]\` |`)
          .join('\n');
        parts.push('### 예산 규모 확인 정책', '| 예산 규모 | 기관 | 정책명 |', '| :--- | :--- | :--- |', bgRows);
      }
      if (deadlineDocs.length === 0 && budgetDocs.length === 0) {
        parts.push('- 본 분석 범위에서 명시적 시행일 또는 예산 수치가 확인된 문서가 없습니다.');
      }
      parts.push('', '---');
    } else if (secId === 'keywords') {
      const kwShown = topNodes.slice(0, isCompact ? 8 : 12);
      const kwRows =
        kwShown
          .map(
            (n, idx) =>
              `| ${idx + 1} | **${n.label}** | ${n.facet_label || '정책'} | ${n.count}건 (${n.share}%) | ${n.related.slice(0, 3).map((r) => r.keyword).join(', ') || '-'} |`
          )
          .join('\n') || '| - | 키워드 없음 | - | 0건 | - |';
      const edgeBullets =
        landscape.network.edges
          .slice(0, isCompact ? 4 : 6)
          .map((e) => `- **${e.source} — ${e.target}**: 함께 나온 문서 **${e.weight}건**`)
          .join('\n') || '- 함께 자주 다뤄진 주제 쌍이 아직 충분하지 않습니다.';
      parts.push(
        '',
        nextHeading('주요 키워드 분석'),
        '',
        `### 1. 상위 정책 키워드 (Top ${kwShown.length})`,
        '| 순위 | 정책 키워드 | 정책 유형 | 문서 수 (비중) | 함께 쓰인 키워드 |',
        '| :---: | :--- | :--- | :---: | :--- |',
        kwRows,
        '',
        '### 2. 함께 자주 쓰인 주제 (정책 연계 쌍)',
        edgeBullets,
        '',
        '---'
      );
    } else if (secId === 'distribution') {
      const catRows =
        landscape.category_distribution
          .map((c) => `| ${c.name} | ${c.count}건 | ${c.share}% |`)
          .join('\n') || '| 자료 없음 | 0건 | 0% |';
      parts.push(
        '',
        nextHeading('분야별 · 권역별 현황'),
        '| 정책 분야 | 건수 | 비중 |',
        '| :--- | :---: | :---: |',
        catRows,
        '',
        '---'
      );
    } else if (secId === 'domestic_list') {
      parts.push(
        '',
        nextHeading('국내 자료 목록'),
        domesticDocs.slice(0, 18).map(docBullet).join('\n') || '- 해당 조건의 국내 자료가 없습니다.',
        '',
        '---'
      );
    } else if (secId === 'global_list') {
      parts.push(
        '',
        nextHeading('국외 자료 목록'),
        intlDocs.slice(0, 12).map(docBullet).join('\n') || '- 해당 조건의 국외 자료가 없습니다.',
        '',
        '---'
      );
    }
  }

  while (parts.length > 0 && (parts[parts.length - 1] === '' || parts[parts.length - 1] === '---')) {
    parts.pop();
  }
  const content = `${parts.join('\n')}\n`;

  const meta = {
    template_type: tplId,
    template_label: tpl.label,
    theme: themeLabel,
    keyword_mode: keywordMode,
    total_docs: docs.length,
    korean_count: domesticDocs.length,
    global_count: intlDocs.length,
    high_impact_count: landscape.high_impact_count,
    fulltext_count: fulltextCount,
    fulltext_pct: fulltextPct,
    budget_count: budgetDocs.length,
    deadline_count: deadlineDocs.length,
    top_categories: landscape.category_distribution.slice(0, 8),
    top_keywords: topNodes.slice(0, 10).map((n) => ({
      label: n.label,
      count: n.count,
      share: n.share,
      facet: n.facet,
      facet_label: n.facet_label,
    })),
    facet_distribution: landscape.facet_distribution || [],
    sections: activeSections,
    doc_ids: docs.map((doc) => doc.id).slice(0, 200),
    ai_enhanced: false,
  };

  const report = {
    id: Date.now(),
    report_date: todayIso,
    title: `[${themeLabel} 교육정책 보고서] ${todayIso}`,
    content,
    report_source: 'rule',
    template_type: tplId,
    meta,
    meta_json: JSON.stringify(meta),
    created_at: new Date().toISOString(),
  };
  sessionReports = [report, ...sessionReports];
  return report;
}

export async function staticApiFetch(path, options = {}) {
  const url = new URL(path, 'http://static.local');
  const pathname = url.pathname;
  const params = url.searchParams;
  const method = (options.method || 'GET').toUpperCase();

  if (pathname === '/api/stats') {
    const stats = await loadJson('stats', 'stats.json');
    return makeJsonResponse(stats);
  }

  if (pathname === '/api/keywords/taxonomy') {
    const taxonomy = await loadTaxonomyOptional();
    return makeJsonResponse(
      taxonomy || {
        facets: Object.entries(STATIC_FACET_META).map(([id, label]) => ({ id, label })),
        keyword_facets: {},
        variant_to_canonical: STATIC_VARIANT_TO_CANONICAL,
      }
    );
  }

  if (pathname === '/api/reports/templates') {
    return makeJsonResponse({
      templates: Object.entries(STATIC_REPORT_TEMPLATES).map(([id, t]) => ({
        id,
        label: t.label,
        default_sections: t.defaultSections,
      })),
    });
  }

  if (pathname === '/api/documents') {
    const allDocs = await loadJson('documents', 'documents.json');
    const filtered = filterDocuments(allDocs, params);
    const sorted = sortDocuments(filtered, params.get('sort_by') || 'latest');
    const offset = Math.max(0, Number(params.get('offset')) || 0);
    const limit = Math.max(1, Math.min(1000, Number(params.get('limit')) || 50));
    const sliced = sorted.slice(offset, offset + limit);
    const headers = { 'X-Total-Count': String(sorted.length) };
    if (params.get('include_meta') === 'true') {
      return makeJsonResponse(
        {
          items: sliced,
          total: sorted.length,
          offset,
          limit,
          has_more: offset + sliced.length < sorted.length,
          fts5_used: false,
        },
        200,
        headers
      );
    }
    return makeJsonResponse(sliced, 200, headers);
  }

  const relatedMatch = pathname.match(/^\/api\/documents\/(\d+)\/related$/);
  if (relatedMatch) {
    const id = Number(relatedMatch[1]);
    const topK = Math.max(1, Math.min(12, Number(params.get('top_k')) || 5));
    const allDocs = await loadJson('documents', 'documents.json');
    const found = allDocs.find((d) => d.id === id);
    if (!found) return makeJsonResponse({ doc_id: id, related: [] });
    return makeJsonResponse(findStaticRelated(allDocs, found, topK));
  }

  const docMatch = pathname.match(/^\/api\/documents\/(\d+)$/);
  if (docMatch) {
    const id = Number(docMatch[1]);
    const allDocs = await loadJson('documents', 'documents.json');
    const found = allDocs.find((d) => d.id === id);
    if (!found) return makeJsonResponse({ detail: 'Document not found' }, 404);
    const peers = found.story_group_id
      ? allDocs
          .filter((d) => d.story_group_id === found.story_group_id && d.id !== found.id)
          .slice(0, 5)
          .map((p) => ({
            id: p.id,
            title: p.translated_title || p.title,
            source_name: p.source_name,
            doc_type: p.doc_type || 'press',
            published_at: p.published_at,
            url: p.canonical_url || p.url,
          }))
      : [];
    return makeJsonResponse({ ...found, related_story_docs: peers });
  }

  if (pathname === '/api/analytics/compare/regions') {
    const allDocs = await loadJson('documents', 'documents.json');
    const rawRegions = params.get('regions') || '';
    const selectedRegions = rawRegions ? rawRegions.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const keyword = params.get('keyword') || '';
    const daysAgo = Number(params.get('days_ago')) || 0;
    return makeJsonResponse(buildStaticRegionalCompare(allDocs, selectedRegions, keyword, daysAgo));
  }

  if (pathname === '/api/analytics/compare/global') {
    const allDocs = await loadJson('documents', 'documents.json');
    const domain = params.get('domain') || params.get('topic') || '';
    const daysAgo = Number(params.get('days_ago')) || 0;
    return makeJsonResponse(buildStaticGlobalCompare(allDocs, domain, daysAgo));
  }

  if (pathname === '/api/analytics/lifecycle') {
    const allDocs = await loadJson('documents', 'documents.json');
    const keyword = params.get('keyword') || '';
    const category = params.get('category') || '전체';
    const daysAgo = Number(params.get('days_ago')) || 0;
    return makeJsonResponse(buildStaticLifecycle(allDocs, keyword, category, daysAgo));
  }

  if (pathname === '/api/calendar') {
    const allDocs = await loadJson('documents', 'documents.json');
    return makeJsonResponse(buildStaticCalendar(allDocs));
  }

  if (pathname === '/api/analytics/insights') {
    const keywordMode = params.get('keyword_mode') === 'broad' ? 'broad' : 'policy';
    const facet = params.get('facet') || 'all';
    const hasFilter = Boolean(
      (params.get('category') && params.get('category') !== '전체') ||
        (params.get('doc_type') && params.get('doc_type') !== '전체') ||
        (params.get('region') && params.get('region') !== '전체') ||
        (params.get('school_level') && params.get('school_level') !== '전체') ||
        (params.get('impact_level') && params.get('impact_level') !== '전체') ||
        Number(params.get('days_ago')) > 0 ||
        (params.get('search') || '').trim() ||
        keywordMode !== 'policy' ||
        (facet && facet !== 'all')
    );
    const topN = Number(params.get('top_n')) || 90;
    const minEdge = Number(params.get('min_edge')) || 1;
    const includeDocs = params.get('include_docs') === 'true';

    if (!hasFilter && topN === 90 && minEdge === 1) {
      const precomputed = includeDocs
        ? await loadJson('insightsWithDocs', 'insights_with_docs.json')
        : await loadJson('insights', 'insights.json');
      const maxValidDateStr = new Date(Date.now() + FUTURE_TOLERANCE_MS).toISOString().slice(0, 10);
      const hasFutureTimeline = (precomputed?.timeline || []).some((pt) => pt.date && pt.date > maxValidDateStr);
      if (!hasFutureTimeline) {
        return makeJsonResponse(precomputed);
      }
    }

    const [allDocs, taxonomy] = await Promise.all([
      loadJson('documents', 'documents.json'),
      loadTaxonomyOptional(),
    ]);
    const filtered = filterDocuments(allDocs, params);
    return makeJsonResponse(
      computeClientInsights(filtered, topN, minEdge, includeDocs, { keywordMode, facet, taxonomy })
    );
  }

  if (pathname === '/api/reports' && method === 'GET') {
    const baseReports = await loadJson('reports', 'reports.json');
    const visible = [...sessionReports, ...baseReports]
      .filter((r) => !deletedReportIds.has(r.id))
      .map((r) => editedReportsMap.get(r.id) || r);
    return makeJsonResponse(visible);
  }

  const reportMatch = pathname.match(/^\/api\/reports\/(\d+)$/);
  if (reportMatch && method === 'GET') {
    const id = Number(reportMatch[1]);
    if (deletedReportIds.has(id)) return makeJsonResponse({ detail: 'Report not found' }, 404);
    const baseReports = await loadJson('reports', 'reports.json');
    const found = editedReportsMap.get(id) || [...sessionReports, ...baseReports].find((r) => r.id === id);
    return found ? makeJsonResponse(found) : makeJsonResponse({ detail: 'Report not found' }, 404);
  }

  if (reportMatch && method === 'PATCH') {
    const id = Number(reportMatch[1]);
    const body = options.body ? JSON.parse(options.body) : {};
    const baseReports = await loadJson('reports', 'reports.json');
    const found = editedReportsMap.get(id) || [...sessionReports, ...baseReports].find((r) => r.id === id);
    if (!found) return makeJsonResponse({ detail: 'Report not found' }, 404);
    const updated = {
      ...found,
      title: body.title !== undefined ? body.title : found.title,
      content: body.content !== undefined ? body.content : found.content,
    };
    editedReportsMap.set(id, updated);
    sessionReports = sessionReports.map((r) => (r.id === id ? updated : r));
    return makeJsonResponse(updated);
  }

  if (reportMatch && method === 'DELETE') {
    const id = Number(reportMatch[1]);
    deletedReportIds.add(id);
    editedReportsMap.delete(id);
    sessionReports = sessionReports.filter((r) => r.id !== id);
    return makeJsonResponse({ deleted: true, id });
  }

  if (pathname === '/api/reports/generate' && method === 'POST') {
    const [allDocs, taxonomy] = await Promise.all([
      loadJson('documents', 'documents.json'),
      loadTaxonomyOptional(),
    ]);
    const rawIds = params.get('doc_ids') || '';
    const explicitIds = rawIds
      ? rawIds
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isFinite(n) && n > 0)
      : null;
    const rawSections = params.get('sections') || '';
    const sectionsList = rawSections ? rawSections.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const created = generateStaticReport(
      allDocs,
      {
        theme: params.get('theme') || '전체 종합',
        template: params.get('template') || 'executive',
        keyword: params.get('keyword') || '',
        daysAgo: Number(params.get('days_ago')) || 0,
        dateFrom: params.get('date_from') || null,
        dateTo: params.get('date_to') || null,
        docType: params.get('doc_type') || null,
        region: params.get('region') || null,
        schoolLevel: params.get('school_level') || null,
        impactLevel: params.get('impact_level') || null,
        collectionId: params.get('collection_id') ? Number(params.get('collection_id')) : null,
        sections: sectionsList,
        explicitDocIds: explicitIds,
        keywordMode: params.get('keyword_mode') || 'policy',
      },
      taxonomy
    );
    if (!created) {
      return makeJsonResponse(
        { detail: '선택한 필터 조건에 일치하는 정책 문서가 없습니다. 필터 범위를 넓혀 주세요.' },
        404
      );
    }
    return makeJsonResponse(created);
  }

  // Workspace endpoints (localStorage backed in static mode)
  if (pathname === '/api/workspace/collections' && method === 'GET') {
    const cols = readJsonStorage(STATIC_WS_COLLECTIONS_KEY, DEFAULT_STATIC_COLLECTIONS);
    return makeJsonResponse(cols);
  }

  if (pathname === '/api/workspace/bookmarks' && method === 'GET') {
    const bms = readJsonStorage(STATIC_WS_BOOKMARKS_KEY, []);
    return makeJsonResponse(bms);
  }

  if (pathname === '/api/workspace/bookmarks' && method === 'POST') {
    const body = options.body ? JSON.parse(options.body) : {};
    const allDocs = await loadJson('documents', 'documents.json');
    const doc = allDocs.find((d) => d.id === Number(body.doc_id));
    if (!doc) return makeJsonResponse({ detail: 'Document not found' }, 404);
    const list = readJsonStorage(STATIC_WS_BOOKMARKS_KEY, []);
    const existingIdx = list.findIndex((x) => x.id === Number(body.doc_id));
    const entry = {
      ...doc,
      workspace: {
        bookmark_id: existingIdx >= 0 ? list[existingIdx].workspace?.bookmark_id || Date.now() : Date.now(),
        collection_id: Number(body.collection_id) || 1,
        status: body.status || 'reviewing',
        memo: body.memo || '',
        tags: body.tags || '',
        updated_at: new Date().toISOString(),
      },
    };
    if (existingIdx >= 0) list[existingIdx] = entry;
    else list.unshift(entry);
    writeJsonStorage(STATIC_WS_BOOKMARKS_KEY, list);
    return makeJsonResponse(entry);
  }

  const wsBmDelete = pathname.match(/^\/api\/workspace\/bookmarks\/(\d+)$/);
  if (wsBmDelete && method === 'DELETE') {
    const docId = Number(wsBmDelete[1]);
    const list = readJsonStorage(STATIC_WS_BOOKMARKS_KEY, []).filter((x) => x.id !== docId);
    writeJsonStorage(STATIC_WS_BOOKMARKS_KEY, list);
    return makeJsonResponse({ deleted: true, doc_id: docId });
  }

  if (pathname === '/api/watch/rules' && method === 'GET') {
    return makeJsonResponse(readJsonStorage(STATIC_WATCH_RULES_KEY, []));
  }

  if (pathname === '/api/watch/rules' && method === 'POST') {
    const body = options.body ? JSON.parse(options.body) : {};
    const list = readJsonStorage(STATIC_WATCH_RULES_KEY, []);
    const created = { id: Date.now(), enabled: true, ...body };
    list.unshift(created);
    writeJsonStorage(STATIC_WATCH_RULES_KEY, list);
    return makeJsonResponse(created);
  }

  const watchRuleMatch = pathname.match(/^\/api\/watch\/rules\/(\d+)$/);
  if (watchRuleMatch && method === 'DELETE') {
    const id = Number(watchRuleMatch[1]);
    const list = readJsonStorage(STATIC_WATCH_RULES_KEY, []).filter((r) => r.id !== id);
    writeJsonStorage(STATIC_WATCH_RULES_KEY, list);
    return makeJsonResponse({ deleted: true, id });
  }

  if (pathname === '/api/watch/notifications') {
    return makeJsonResponse({ unread_count: 0, items: [] });
  }

  if (pathname === '/api/watch/notifications/read-all' && method === 'POST') {
    return makeJsonResponse({ ok: true, unread_count: 0 });
  }

  if (pathname === '/api/ai/config') {
    return makeJsonResponse({
      provider: 'none',
      base_url: 'http://127.0.0.1:11434',
      model_name: 'qwen2.5:7b',
      enabled: false,
      zero_ai_strict_mode: true,
      has_api_key: false,
      static_mode: true,
    });
  }

  if (pathname === '/api/ai/ask' && method === 'POST') {
    const body = options.body ? JSON.parse(options.body) : {};
    const q = String(body.question || '').trim();
    const allDocs = await loadJson('documents', 'documents.json');
    const tokens = q.toLowerCase().split(/\s+/).filter((t) => t.length >= 2);
    const ranked = allDocs
      .map((d) => {
        const hay = [d.title, d.translated_title, d.keywords, d.content, d.source_name].filter(Boolean).join(' ').toLowerCase();
        const hits = tokens.reduce((acc, tok) => acc + (hay.includes(tok) ? 1 : 0), 0);
        return { doc: d, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || parseDateMs(b.doc.published_at) - parseDateMs(a.doc.published_at))
      .slice(0, 6);
    const citations = ranked.map(({ doc }) => ({
      id: doc.id,
      title: doc.translated_title || doc.title,
      source_name: doc.source_name,
      published_date: toDateStr(doc.published_at),
      url: doc.url,
    }));
    const lines = citations.length
      ? citations.map((c, idx) => `${idx + 1}. **[#${c.id}]** ${c.title} (${c.source_name} · ${c.published_date})`).join('\n')
      : '일치하는 정책 문서를 찾지 못했습니다. 핵심 키워드로 다시 질문해 보세요.';
    return makeJsonResponse({
      mode: 'factual_extract',
      answer: `**[정적 스냅샷 사실 근거 검색 결과]**\n\n질문: "${q}"\n\n${lines}`,
      citations,
    });
  }

  if (pathname === '/api/channels/health') {
    const autosave = await loadJson('autosave', 'autosave.json');
    return makeJsonResponse(
      autosave.channel_health || {
        total_channels: 42,
        monitored_count: 0,
        healthy_count: 0,
        warning_count: 0,
        error_count: 0,
        channels: [],
      }
    );
  }

  if (pathname === '/api/autosave/config' && method === 'GET') {
    const autosave = await loadJson('autosave', 'autosave.json');
    return makeJsonResponse(autosave.config);
  }

  if (pathname === '/api/autosave/config' && method === 'POST') {
    const autosave = await loadJson('autosave', 'autosave.json');
    return makeJsonResponse({
      ...autosave.config,
      static_mode: true,
      message: 'GitHub Pages 정적 배포에서는 GitHub Actions가 30분마다 자동 수집합니다.',
    });
  }

  if (pathname === '/api/autosave/history') {
    const autosave = await loadJson('autosave', 'autosave.json');
    const limit = Math.max(1, Math.min(50, Number(params.get('limit')) || 20));
    return makeJsonResponse((autosave.history || []).slice(0, limit));
  }

  if (pathname === '/api/collect/status') {
    const autosave = await loadJson('autosave', 'autosave.json');
    return makeJsonResponse({
      running: false,
      trigger: 'auto',
      added_count: autosave.config?.last_run?.added_count || 0,
      scanned_sources: 42,
      total_sources: 42,
      failed_sources: [],
      last_error: null,
      next_run_at: null,
      static_mode: true,
    });
  }

  if (pathname === '/api/collect' && method === 'POST') {
    return makeJsonResponse({
      started: false,
      running: false,
      static_mode: true,
      message: 'GitHub Pages 정적 모드에서는 GitHub Actions가 30분마다 자동 수집·배포합니다.',
    });
  }

  return makeJsonResponse({ detail: `Unsupported static route: ${pathname}` }, 404);
}
