const BASE_URL = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') + '/';

const cache = {
  documents: null,
  stats: null,
  insights: null,
  insightsWithDocs: null,
  reports: null,
  autosave: null,
};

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
  if (cache[key]) return cache[key];
  const res = await fetch(`${BASE_URL}data/${filename}`, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`정적 스냅샷(${filename})을 불러오지 못했습니다 (${res.status})`);
  }
  const data = await res.json();
  cache[key] = data;
  return data;
}

function parseDateMs(iso) {
  if (!iso) return 0;
  const normalized = iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

function toDateStr(iso) {
  if (!iso) return '';
  return String(iso).slice(0, 10);
}

function splitKeywords(raw) {
  if (!raw) return [];
  const seen = new Set();
  const out = [];
  for (const part of String(raw).split(',')) {
    const kw = part.trim();
    if (!kw || kw.length < 2 || seen.has(kw)) continue;
    seen.add(kw);
    out.push(kw);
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

  let cutoffMs = 0;
  if (daysAgo > 0) {
    const latestMs = allDocs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
    cutoffMs = Math.max(Date.now(), latestMs) - daysAgo * 86400 * 1000;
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
    if (cutoffMs > 0 && parseDateMs(doc.published_at) < cutoffMs) return false;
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

function computeClientInsights(docs, topN, minEdge, includeDocs) {
  const totalDocs = docs.length;
  const nowIso = new Date().toISOString();
  if (totalDocs === 0) {
    return {
      total_docs: 0,
      korean_count: 0,
      global_count: 0,
      high_impact_count: 0,
      unique_keyword_count: 0,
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
  const pairDocs = new Map();
  const docKeywords = new Map();

  const latestMs = docs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
  const recentCutoffMs = latestMs - 14 * 86400 * 1000;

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

    const dstr = toDateStr(doc.published_at);
    if (dstr) dateMap.set(dstr, (dateMap.get(dstr) || 0) + 1);

    const kws = splitKeywords(doc.keywords);
    docKeywords.set(doc.id, kws);
    for (const kw of kws) {
      if (!kwDocs.has(kw)) kwDocs.set(kw, []);
      kwDocs.get(kw).push(doc);
      if (!kwCats.has(kw)) kwCats.set(kw, new Map());
      const cm = kwCats.get(kw);
      cm.set(cat, (cm.get(cat) || 0) + 1);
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

  const sortedKws = [...kwDocs.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, topN);
  const selectedSet = new Set(sortedKws.map(([k]) => k));
  const maxCount = Math.max(sortedKws[0]?.[1]?.length || 1, 1);

  const catPalette = [...catMap.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const clusterIndexOfCat = (cat) => {
    const idx = catPalette.indexOf(cat);
    return idx >= 0 ? idx % 6 : 0;
  };

  let rawEdges = [];
  for (const item of pairDocs.values()) {
    if (!selectedSet.has(item.source) || !selectedSet.has(item.target)) continue;
    rawEdges.push(item);
  }
  let appliedMinEdge = minEdge;
  let edgesFiltered = rawEdges.filter((e) => e.docs.length >= appliedMinEdge);
  if (edgesFiltered.length === 0 && appliedMinEdge > 1) {
    appliedMinEdge = 1;
    edgesFiltered = rawEdges.filter((e) => e.docs.length >= 1);
  }
  edgesFiltered.sort((a, b) => b.docs.length - a.docs.length);
  const maxEdgeWeight = Math.max(edgesFiltered[0]?.docs.length || 1, 1);

  const adj = new Map();
  for (const kw of selectedSet) adj.set(kw, []);
  const edges = edgesFiltered.slice(0, 260).map((e) => {
    const w = e.docs.length;
    adj.get(e.source).push({ keyword: e.target, weight: w });
    adj.get(e.target).push({ keyword: e.source, weight: w });
    const dates = e.docs.map((d) => toDateStr(d.published_at)).filter(Boolean).sort();
    return {
      id: `${e.source}__${e.target}`,
      source: e.source,
      target: e.target,
      weight: w,
      strength: Number((w / maxEdgeWeight).toFixed(2)),
      first_seen: dates[0] || '',
      last_seen: dates[dates.length - 1] || '',
      doc_ids: e.docs.map((d) => d.id),
      sample_docs: e.docs.slice(0, 5).map(summarizeDocRef),
      top_docs: e.docs.slice(0, 5).map(summarizeDocRef),
    };
  });

  const maxDegree = Math.max(...[...adj.values()].map((list) => list.length), 1);

  const nodes = sortedKws.map(([kw, kdocs]) => {
    const count = kdocs.length;
    const share = Number(((count / totalDocs) * 100).toFixed(1));
    const weight = Number((count / maxCount).toFixed(3));
    const tfidf = Number((count * (1 + Math.log((totalDocs + 1) / (count + 1)))).toFixed(2));
    const neighbors = (adj.get(kw) || []).sort((a, b) => b.weight - a.weight);
    const degree = neighbors.length;
    const centrality = Number(((degree / maxDegree) * 100).toFixed(1));
    const topCat = [...(kwCats.get(kw)?.entries() || [])].sort((a, b) => b[1] - a[1])[0]?.[0] || '초중등교육';
    const cluster = clusterIndexOfCat(topCat);
    const recentCount = kdocs.filter((d) => parseDateMs(d.published_at) >= recentCutoffMs).length;
    const dates = kdocs.map((d) => toDateStr(d.published_at)).filter(Boolean).sort();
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
      recent_count: recentCount,
      first_seen: dates[0] || '',
      last_seen: dates[dates.length - 1] || '',
      bridge_score: centrality,
      is_bridge: degree >= 4 && centrality >= 50,
      related: neighbors.slice(0, 6),
      doc_ids: kdocs.map((d) => d.id),
      top_docs: kdocs.slice(0, 6).map(summarizeDocRef),
    };
  });

  const wordcloud = nodes.map((n) => ({
    text: n.label,
    count: n.count,
    share: n.share,
    weight: n.weight,
    tfidf: n.tfidf,
    centrality: n.centrality,
    cluster: n.cluster,
    category: n.category,
    recent_count: n.recent_count,
    related: n.related,
    doc_ids: n.doc_ids,
    top_docs: n.top_docs,
  }));

  const clusterGroups = new Map();
  for (const n of nodes) {
    if (!clusterGroups.has(n.cluster)) clusterGroups.set(n.cluster, []);
    clusterGroups.get(n.cluster).push(n);
  }
  const clusters = [...clusterGroups.entries()]
    .map(([cid, cnodes]) => {
      const docSet = new Set();
      const topDocList = [];
      for (const n of cnodes) {
        for (const id of n.doc_ids) docSet.add(id);
        for (const td of n.top_docs) {
          if (!topDocList.some((x) => x.id === td.id)) topDocList.push(td);
        }
      }
      return {
        id: cid,
        name: cnodes.slice(0, 3).map((n) => n.label).join(' · '),
        color_index: cid % 6,
        keywords: cnodes.map((n) => n.label),
        keyword_count: cnodes.length,
        doc_count: docSet.size,
        top_docs: topDocList.slice(0, 5),
      };
    })
    .sort((a, b) => b.doc_count - a.doc_count);

  const docNodes = [];
  const docEdges = [];
  if (includeDocs) {
    const scoredDocs = docs
      .map((d) => ({ doc: d, matched: (docKeywords.get(d.id) || []).filter((k) => selectedSet.has(k)) }))
      .filter((x) => x.matched.length >= 2)
      .slice(0, 45);
    for (const { doc, matched } of scoredDocs) {
      const pubDate = toDateStr(doc.published_at);
      const rawTitle = doc.translated_title || doc.title || '';
      const shortTitle = rawTitle.length > 26 ? `${rawTitle.slice(0, 26)}…` : rawTitle;
      const docNodeId = `doc:${doc.id}`;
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
        first_seen: pubDate,
        cluster: clusterIndexOfCat(doc.category || '초중등교육'),
        degree: matched.length,
        node_type: 'document',
      });
      for (const kw of matched.slice(0, 5)) {
        docEdges.push({
          id: `${docNodeId}__${kw}`,
          source: docNodeId,
          target: kw,
          weight: 1,
          strength: 0.45,
          first_seen: pubDate,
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

  const recent7dCutoff = latestMs - 7 * 86400 * 1000;
  const baselineCutoff = latestMs - 28 * 86400 * 1000;
  const burstKeywords = nodes
    .map((n) => {
      const kdocs = kwDocs.get(n.label) || [];
      const r7 = kdocs.filter((d) => parseDateMs(d.published_at) >= recent7dCutoff).length;
      const baseTotal = kdocs.filter((d) => {
        const t = parseDateMs(d.published_at);
        return t >= baselineCutoff && t < recent7dCutoff;
      }).length;
      const baseWeekly = Number((baseTotal / 3).toFixed(2));
      const wowPct = baseWeekly > 0 ? Math.round(((r7 - baseWeekly) / baseWeekly) * 100) : r7 > 0 ? 100 : 0;
      const burstZ = Number(((r7 - baseWeekly) / Math.sqrt(Math.max(baseWeekly, 0.5))).toFixed(2));
      const sparkline = [6, 5, 4, 3, 2, 1, 0].map((dIdx) => {
        const dayStart = latestMs - (dIdx + 1) * 86400 * 1000;
        const dayEnd = latestMs - dIdx * 86400 * 1000;
        return kdocs.filter((d) => {
          const t = parseDateMs(d.published_at);
          return t >= dayStart && t < dayEnd;
        }).length;
      });
      return {
        keyword: n.label,
        category: n.category,
        count: n.count,
        recent_7d: r7,
        baseline_weekly: baseWeekly,
        wow_pct: wowPct,
        burst_z: burstZ,
        momentum: burstZ >= 1.5 ? 'surging' : burstZ >= 0.4 ? 'rising' : burstZ <= -0.8 ? 'cooling' : 'steady',
        sparkline,
      };
    })
    .sort((a, b) => b.burst_z - a.burst_z || b.recent_7d - a.recent_7d)
    .slice(0, 10);

  const topCat = catDist[0];
  const topKw = nodes[0];
  const topEdge = edges[0];
  const headline = topKw
    ? `총 ${totalDocs}건 중 '${topCat?.name || '전체'}' 분야(${topCat?.share || 0}%)와 '${topKw.label}' 키워드(${topKw.count}건)가 가장 활발합니다.`
    : `총 ${totalDocs}건의 정책 문서가 분석되었습니다.`;

  const signals = [];
  if (topKw) {
    signals.push({
      id: 'top-keyword',
      type: 'dominant',
      badge: '핵심 키워드',
      title: `'${topKw.label}' 최다 출현 (${topKw.count}건)`,
      summary: `전체 분석 문서의 ${topKw.share}%에서 등장하며 ${topKw.degree}개 키워드와 연결되어 있습니다.`,
      metric: `${topKw.count}건`,
      related_keywords: topKw.related.slice(0, 3).map((r) => r.keyword),
      doc_ids: topKw.doc_ids.slice(0, 6),
    });
  }
  if (topEdge) {
    signals.push({
      id: 'top-pair',
      type: 'cooccurrence',
      badge: '동시 출현',
      title: `${topEdge.source} — ${topEdge.target}`,
      summary: `두 주제가 ${topEdge.weight}건의 문서에서 함께 다뤄지며 정책 연계 흐름을 보입니다.`,
      metric: `${topEdge.weight}건`,
      related_keywords: [topEdge.source, topEdge.target],
      doc_ids: topEdge.doc_ids.slice(0, 6),
    });
  }
  if (topCat) {
    signals.push({
      id: 'top-category',
      type: 'category',
      badge: '주도 분야',
      title: `${topCat.name} (${topCat.share}%)`,
      summary: `선택된 조건에서 가장 높은 비중(${topCat.count}건)을 차지하는 정책 영역입니다.`,
      metric: `${topCat.count}건`,
      related_keywords: nodes.filter((n) => n.category === topCat.name).slice(0, 3).map((n) => n.label),
      doc_ids: docs.filter((d) => d.category === topCat.name).slice(0, 6).map((d) => d.id),
    });
  }

  const maxPossibleEdges = nodes.length > 1 ? (nodes.length * (nodes.length - 1)) / 2 : 1;
  const density = Number((edges.length / maxPossibleEdges).toFixed(4));

  return {
    total_docs: totalDocs,
    korean_count: koreanCount,
    global_count: globalCount,
    high_impact_count: highImpactCount,
    unique_keyword_count: kwDocs.size,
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
    const latestMs = allDocs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
    const cutoff = Math.max(Date.now(), latestMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => parseDateMs(d.published_at) >= cutoff);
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
    const latestMs = allDocs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
    const cutoff = Math.max(Date.now(), latestMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => parseDateMs(d.published_at) >= cutoff);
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
    const latestMs = allDocs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
    const cutoff = Math.max(Date.now(), latestMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => parseDateMs(d.published_at) >= cutoff);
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

function generateStaticReport(allDocs, theme, daysAgo, docType, region = null, schoolLevel = null, explicitDocIds = null) {
  let docs = allDocs;
  if (Array.isArray(explicitDocIds) && explicitDocIds.length > 0) {
    const idSet = new Set(explicitDocIds);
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
    if (daysAgo > 0) {
      const latestMs = docs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
      const cutoff = Math.max(Date.now(), latestMs) - daysAgo * 86400 * 1000;
      docs = docs.filter((d) => parseDateMs(d.published_at) >= cutoff);
    }
    if (theme && theme !== '전체 종합') {
      const q = theme.toLowerCase();
      docs = docs.filter((d) =>
        [d.category, d.secondary_categories, d.title, d.keywords].some((f) => f && String(f).toLowerCase().includes(q))
      );
    }
    docs = docs.slice(0, 150);
    if (docs.length < 5) docs = allDocs.slice(0, 100);
  }

  const landscape = computeClientInsights(docs, 30, 2, false);
  const todayIso = new Date().toISOString().slice(0, 10);
  const [y, m, d] = todayIso.split('-');
  const todayKr = `${y}년 ${m}월 ${d}일`;
  const suffixes = [];
  if (region && region !== '전체') suffixes.push(region);
  if (docType && docType !== '전체') suffixes.push(DOC_TYPE_LABELS[docType] || docType);
  if (schoolLevel && schoolLevel !== '전체') suffixes.push(schoolLevel);
  if (daysAgo > 0) suffixes.push(`최근 ${daysAgo}일`);
  const scopeSuffix = suffixes.length > 0 ? ` · ${suffixes.join(' / ')}` : '';
  const themeLabel = `${theme || '전체 종합'}${scopeSuffix}`;

  const domestic = [];
  const international = [];
  const highImpact = [];
  for (const doc of docs) {
    const title = doc.translated_title || doc.title;
    const reg = doc.region || '기타';
    const dtStr = toDateStr(doc.published_at);
    const bullet = `- **[${doc.source_name} · ${reg}]** ${title}${dtStr ? ` (${dtStr})` : ''}`;
    if (doc.impact_level === 'HIGH') highImpact.push(bullet);
    if (reg.startsWith('해외') || reg.startsWith('국제기구') || doc.lang !== 'ko') international.push(bullet);
    else domestic.push(bullet);
  }

  const typeSummary = landscape.doc_type_distribution
    .map((t) => `${DOC_TYPE_LABELS[t.type] || t.type} ${t.count}건`)
    .join(' · ');

  const topNodes = landscape.network.nodes.slice(0, 12);
  const kwRows =
    topNodes
      .map(
        (n, idx) =>
          `| ${idx + 1} | **${n.label}** | ${n.count}건 (${n.share}%) | ${n.related.slice(0, 3).map((r) => r.keyword).join(', ') || '-'} |`
      )
      .join('\n') || '| - | 키워드 없음 | 0건 | - |';

  const edgeBullets =
    landscape.network.edges
      .slice(0, 6)
      .map((e) => `- **${e.source} — ${e.target}**: 함께 나온 문서 **${e.weight}건**`)
      .join('\n') || '- 함께 자주 다뤄진 주제 쌍이 아직 충분하지 않습니다.';

  const catRows =
    landscape.category_distribution
      .map((c) => `| ${c.name} | ${c.count}건 | ${c.share}% |`)
      .join('\n') || '| 자료 없음 | 0건 | 0% |';

  const topCat = landscape.category_distribution[0] || { name: '-', count: 0, share: 0 };
  const topKw = topNodes[0] || { label: '-', count: 0 };

  const content = `# 교육정책 동향 보고서 — ${themeLabel} (${todayKr})

> **요약**: ${landscape.headline}  
> **대상 문서**: 총 **${docs.length}건** (국내 ${domestic.length}건 · 국외 ${international.length}건 / ${typeSummary})

---

## Ⅰ. 요약
- **가장 활발한 분야**: ${topCat.name} (${topCat.count}건, ${topCat.share}%)
- **가장 많이 다뤄진 키워드**: ${topKw.label} (${topKw.count}건)
- **주요 정책**: ${landscape.high_impact_count}건 (전체 ${docs.length}건 중)

---

## Ⅱ. 주요 키워드

### 1. 상위 키워드 (Top 12)
| 순위 | 키워드 | 문서 수 (비중) | 함께 쓰인 키워드 |
| :--- | :--- | :--- | :--- |
${kwRows}

### 2. 함께 자주 쓰인 주제
${edgeBullets}

---

## Ⅲ. 분야별 현황
| 정책 분야 | 건수 | 비중 |
| :--- | :--- | :--- |
${catRows}

---

## Ⅳ. 주요 정책
${highImpact.slice(0, 8).join('\n') || '- 해당 조건에서 주요 정책으로 분류된 자료가 없습니다.'}

---

## Ⅴ. 국내 자료 목록
${domestic.slice(0, 15).join('\n') || '- 해당 조건의 국내 자료가 없습니다.'}

---

## Ⅵ. 국외 자료 목록
${international.slice(0, 10).join('\n') || '- 해당 조건의 국외 자료가 없습니다.'}
`;

  const report = {
    id: Date.now(),
    report_date: todayIso,
    title: `[${themeLabel} 교육정책 보고서] ${todayIso}`,
    content,
    report_source: 'rule',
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

  if (pathname === '/api/documents') {
    const allDocs = await loadJson('documents', 'documents.json');
    const filtered = filterDocuments(allDocs, params);
    const sorted = sortDocuments(filtered, params.get('sort_by') || 'latest');
    const offset = Math.max(0, Number(params.get('offset')) || 0);
    const limit = Math.max(1, Math.min(200, Number(params.get('limit')) || 50));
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
            url: p.url,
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
    const hasFilter = Boolean(
      (params.get('category') && params.get('category') !== '전체') ||
        (params.get('doc_type') && params.get('doc_type') !== '전체') ||
        (params.get('region') && params.get('region') !== '전체') ||
        (params.get('school_level') && params.get('school_level') !== '전체') ||
        (params.get('impact_level') && params.get('impact_level') !== '전체') ||
        Number(params.get('days_ago')) > 0 ||
        (params.get('search') || '').trim()
    );
    const topN = Number(params.get('top_n')) || 90;
    const minEdge = Number(params.get('min_edge')) || 1;
    const includeDocs = params.get('include_docs') === 'true';

    if (!hasFilter && topN === 90 && minEdge === 1) {
      const precomputed = includeDocs
        ? await loadJson('insightsWithDocs', 'insights_with_docs.json')
        : await loadJson('insights', 'insights.json');
      return makeJsonResponse(precomputed);
    }

    const allDocs = await loadJson('documents', 'documents.json');
    const filtered = filterDocuments(allDocs, params);
    return makeJsonResponse(computeClientInsights(filtered, topN, minEdge, includeDocs));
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
    const allDocs = await loadJson('documents', 'documents.json');
    const theme = params.get('theme') || '전체 종합';
    const daysAgo = Number(params.get('days_ago')) || 0;
    const docType = params.get('doc_type') || null;
    const region = params.get('region') || null;
    const schoolLevel = params.get('school_level') || null;
    const rawIds = params.get('doc_ids') || '';
    const explicitIds = rawIds
      ? rawIds
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isFinite(n) && n > 0)
      : null;
    const created = generateStaticReport(allDocs, theme, daysAgo, docType, region, schoolLevel, explicitIds);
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
