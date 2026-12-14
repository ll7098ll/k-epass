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

const DOC_TYPE_LABELS = {
  press: '보도자료',
  research: '국책연구',
  media: '교육언론',
  legislation: '정책·입법',
  academic: '해외·학술',
};

function makeJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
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

function filterDocuments(allDocs, params) {
  const category = params.get('category');
  const docType = params.get('doc_type');
  const region = params.get('region');
  const schoolLevel = params.get('school_level');
  const daysAgo = Number(params.get('days_ago')) || 0;
  const search = (params.get('search') || '').trim().toLowerCase();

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
    if (cutoffMs > 0 && parseDateMs(doc.published_at) < cutoffMs) return false;
    if (search) {
      const fields = [doc.title, doc.translated_title, doc.content, doc.keywords, doc.source_name];
      if (!fields.some((f) => f && String(f).toLowerCase().includes(search))) return false;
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
    generated_at: nowIso,
  };
}

function generateStaticReport(allDocs, theme, daysAgo, docType) {
  let docs = allDocs;
  if (docType && docType !== '전체') {
    docs = docs.filter((d) => (d.doc_type || 'press') === docType);
  }
  if (daysAgo > 0) {
    const latestMs = docs.reduce((mx, d) => Math.max(mx, parseDateMs(d.published_at)), 0) || Date.now();
    const cutoff = Math.max(Date.now(), latestMs) - daysAgo * 86400 * 1000;
    docs = docs.filter((d) => parseDateMs(d.published_at) >= cutoff);
  }
  if (theme && theme !== '전체 종합') {
    const q = theme.toLowerCase();
    docs = docs.filter((d) =>
      [d.category, d.title, d.keywords].some((f) => f && String(f).toLowerCase().includes(q))
    );
  }
  docs = docs.slice(0, 150);
  if (docs.length < 5) docs = allDocs.slice(0, 100);

  const landscape = computeClientInsights(docs, 30, 2, false);
  const todayIso = new Date().toISOString().slice(0, 10);
  const [y, m, d] = todayIso.split('-');
  const todayKr = `${y}년 ${m}월 ${d}일`;
  const periodLabel = daysAgo > 0 ? ` · 최근 ${daysAgo}일` : '';
  const themeLabel = `${theme || '전체 종합'}${periodLabel}`;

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
    const limit = Math.max(1, Math.min(200, Number(params.get('limit')) || 50));
    return makeJsonResponse(sorted.slice(0, limit));
  }

  const docMatch = pathname.match(/^\/api\/documents\/(\d+)$/);
  if (docMatch) {
    const id = Number(docMatch[1]);
    const allDocs = await loadJson('documents', 'documents.json');
    const found = allDocs.find((d) => d.id === id);
    return found ? makeJsonResponse(found) : makeJsonResponse({ detail: 'Document not found' }, 404);
  }

  if (pathname === '/api/analytics/insights') {
    const hasFilter = Boolean(
      (params.get('category') && params.get('category') !== '전체') ||
        (params.get('doc_type') && params.get('doc_type') !== '전체') ||
        (params.get('region') && params.get('region') !== '전체') ||
        (params.get('school_level') && params.get('school_level') !== '전체') ||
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
    return makeJsonResponse([...sessionReports, ...baseReports]);
  }

  const reportMatch = pathname.match(/^\/api\/reports\/(\d+)$/);
  if (reportMatch && method === 'GET') {
    const id = Number(reportMatch[1]);
    const baseReports = await loadJson('reports', 'reports.json');
    const found = [...sessionReports, ...baseReports].find((r) => r.id === id);
    return found ? makeJsonResponse(found) : makeJsonResponse({ detail: 'Report not found' }, 404);
  }

  if (pathname === '/api/reports/generate' && method === 'POST') {
    const allDocs = await loadJson('documents', 'documents.json');
    const theme = params.get('theme') || '전체 종합';
    const daysAgo = Number(params.get('days_ago')) || 0;
    const docType = params.get('doc_type') || null;
    const created = generateStaticReport(allDocs, theme, daysAgo, docType);
    return makeJsonResponse(created);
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
