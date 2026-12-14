/**
 * K-EPASS Obsidian-Grade Knowledge Graph — 설정, 테마 토큰, 색상 규칙, 로컬 그래프 유틸
 */

export const DEFAULT_GRAPH_SETTINGS = {
  // Filters
  showOrphans: true,
  showDocNodes: false,
  // Groups
  colorBy: 'cluster', // 'cluster' | 'category' | 'recency'
  // Display
  textFadeThreshold: 0.72,
  nodeSizeScale: 0.96,
  linkThickness: 0.9,
  showTwoHop: true,
  curvedLinks: false,
  // Forces (Obsidian Graph View 스타일)
  centerForce: 0.42, // 0.08 ~ 1.0
  repelForce: 1.0, // 0.3 ~ 2.4
  linkForce: 0.8, // 0.2 ~ 1.8
  linkDistance: 1.0, // 0.45 ~ 2.2
};

export const FORCE_DEFAULTS = {
  centerForce: DEFAULT_GRAPH_SETTINGS.centerForce,
  repelForce: DEFAULT_GRAPH_SETTINGS.repelForce,
  linkForce: DEFAULT_GRAPH_SETTINGS.linkForce,
  linkDistance: DEFAULT_GRAPH_SETTINGS.linkDistance,
};

const LIGHT_CATEGORY_COLORS = {
  'AI·디지털 교육': '#2563eb',
  'AI/디지털 교육': '#2563eb',
  '교육과정·수업': '#0d9488',
  '초중등교육': '#0d9488',
  '대입·수능·평가': '#7c3aed',
  '고등교육·대학': '#4f46e5',
  '고등교육': '#4f46e5',
  '유아·돌봄·복지': '#d97706',
  '교육 복지/늘봄': '#d97706',
  '교권·안전·인성': '#e11d48',
  '교권/안전': '#e11d48',
  '교원·연수·인사': '#0284c7',
  '진로·직업·평생': '#059669',
  '특수·다문화·포용': '#db2777',
  '교육행정·재정·자치': '#64748b',
  '지역·교육특구': '#ea580c',
  '글로벌 교육동향': '#6366f1',
};

const DARK_CATEGORY_COLORS = {
  'AI·디지털 교육': '#60a5fa',
  'AI/디지털 교육': '#60a5fa',
  '교육과정·수업': '#2dd4bf',
  '초중등교육': '#2dd4bf',
  '대입·수능·평가': '#a78bfa',
  '고등교육·대학': '#818cf8',
  '고등교육': '#818cf8',
  '유아·돌봄·복지': '#fbbf24',
  '교육 복지/늘봄': '#fbbf24',
  '교권·안전·인성': '#fb7185',
  '교권/안전': '#fb7185',
  '교원·연수·인사': '#38bdf8',
  '진로·직업·평생': '#34d399',
  '특수·다문화·포용': '#f472b6',
  '교육행정·재정·자치': '#94a3b8',
  '지역·교육특구': '#fb923c',
  '글로벌 교육동향': '#a5b4fc',
};

let colorProbeCtx = null;
const colorRgbCache = new Map();

/**
 * #hex, rgb/rgba, oklch(), color-mix() 등 모든 CSS 색상을 Canvas 2D용 [r, g, b] 튜플로 안전 변환합니다.
 */
export function parseColorToRgb(colorStr, fallback = [96, 165, 250]) {
  if (!colorStr || typeof colorStr !== 'string') return fallback;
  const s = colorStr.trim();
  if (!s) return fallback;

  if (colorRgbCache.has(s)) return colorRgbCache.get(s);

  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (hex.length >= 6) {
      const n = parseInt(hex.slice(0, 6), 16);
      if (!Number.isNaN(n)) {
        const res = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        colorRgbCache.set(s, res);
        return res;
      }
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/);
  if (m) {
    const res = [Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3]))];
    colorRgbCache.set(s, res);
    return res;
  }

  // OKLCH / color-mix 등 최신 CSS 색공간 → 오프스크린 1×1 Canvas 픽셀 샘플링으로 sRGB 변환
  if (typeof document !== 'undefined') {
    try {
      if (!colorProbeCtx) {
        const probe = document.createElement('canvas');
        probe.width = 1;
        probe.height = 1;
        colorProbeCtx = probe.getContext('2d', { willReadFrequently: true });
      }
      if (colorProbeCtx) {
        colorProbeCtx.clearRect(0, 0, 1, 1);
        colorProbeCtx.fillStyle = '#000000';
        colorProbeCtx.fillStyle = s;
        colorProbeCtx.fillRect(0, 0, 1, 1);
        const data = colorProbeCtx.getImageData(0, 0, 1, 1).data;
        const res = [data[0], data[1], data[2]];
        colorRgbCache.set(s, res);
        return res;
      }
    } catch {
      // ignore probe failure
    }
  }

  return fallback;
}

export function rgba(rgb, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
}

/**
 * theme.css의 CSS 변수를 읽어 Canvas 2D 렌더링용 실시간 테마 팔레트를 반환합니다.
 */
export function readGraphTheme() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return buildFallbackTheme(false);
  }
  const root = document.documentElement;
  const isDark = root.getAttribute('data-theme') === 'dark';
  const cs = window.getComputedStyle(root);
  const get = (varName, fb) => (cs.getPropertyValue(varName) || '').trim() || fb;

  const toneHex = [
    get('--tone-0', isDark ? '#7ba4d9' : '#1b365d'),
    get('--tone-1', isDark ? '#65a5bd' : '#366680'),
    get('--tone-2', isDark ? '#63b09f' : '#3e7568'),
    get('--tone-3', isDark ? '#c99d6f' : '#8c6843'),
  ];

  const accentHex = get('--accent', isDark ? '#6b94cc' : '#1b365d');
  const bgSurface = get('--graph-bg', isDark ? '#13161c' : '#fafaf8');
  const textPrimary = get('--graph-label', isDark ? '#e2e6ee' : '#23262b');
  const textSecondary = get('--text-secondary', isDark ? '#b8c0cc' : '#4e535b');
  const textMuted = get('--text-muted', isDark ? '#7c8594' : '#818791');
  const edgeHex = get('--graph-edge', isDark ? '#2f3644' : '#d1d5ce');
  const nodeStroke = get('--graph-node-stroke', isDark ? '#13161c' : '#fafaf8');
  const labelHalo = get('--graph-label-halo', isDark ? 'rgba(19, 22, 28, 0.88)' : 'rgba(250, 250, 248, 0.9)');

  return {
    isDark,
    bgSurface,
    dotGrid: get('--graph-dot', isDark ? 'rgba(255, 255, 255, 0.045)' : 'rgba(23, 25, 28, 0.055)'),
    accentHex,
    accentRgb: parseColorToRgb(accentHex),
    textPrimary,
    textPrimaryRgb: parseColorToRgb(textPrimary, isDark ? [226, 230, 238] : [35, 38, 43]),
    textSecondary,
    textMuted,
    edgeRgb: parseColorToRgb(edgeHex, isDark ? [47, 54, 68] : [209, 213, 206]),
    docNodeRgb: isDark ? [124, 133, 148] : [129, 135, 145],
    docHighRgb: isDark ? [224, 112, 112] : [174, 58, 58],
    searchMatchRgb: isDark ? [201, 157, 111] : [140, 104, 67],
    nodeStroke,
    labelHalo,
    clusterHex: toneHex,
    clusterRgb: toneHex.map((c) => parseColorToRgb(c)),
    categoryColors: isDark ? DARK_CATEGORY_COLORS : LIGHT_CATEGORY_COLORS,
    fontFamily: '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  };
}

function buildFallbackTheme(isDark) {
  const hexes = isDark
    ? ['#60a5fa', '#2dd4bf', '#a78bfa', '#fbbf24', '#fb7185', '#38bdf8']
    : ['#2563eb', '#0d9488', '#7c3aed', '#d97706', '#e11d48', '#0284c7'];
  return {
    isDark,
    bgSurface: isDark ? '#0e131d' : '#ffffff',
    dotGrid: isDark ? 'rgba(148,163,184,0.09)' : 'rgba(100,116,139,0.11)',
    accentHex: isDark ? '#60a5fa' : '#2563eb',
    accentRgb: parseColorToRgb(isDark ? '#60a5fa' : '#2563eb'),
    textPrimary: isDark ? '#f3f6fb' : '#111827',
    textPrimaryRgb: isDark ? [243, 246, 251] : [17, 24, 39],
    textSecondary: isDark ? '#c5cedc' : '#4b5563',
    textMuted: isDark ? '#8492a6' : '#768091',
    edgeRgb: isDark ? [71, 85, 105] : [203, 213, 225],
    docNodeRgb: isDark ? [148, 163, 184] : [100, 116, 139],
    docHighRgb: isDark ? [248, 113, 113] : [220, 38, 38],
    searchMatchRgb: isDark ? [251, 191, 36] : [217, 119, 6],
    nodeStroke: isDark ? '#0e131d' : '#ffffff',
    labelHalo: isDark ? 'rgba(14,19,29,0.88)' : 'rgba(255,255,255,0.92)',
    clusterHex: hexes,
    clusterRgb: hexes.map((c) => parseColorToRgb(c)),
    categoryColors: isDark ? DARK_CATEGORY_COLORS : LIGHT_CATEGORY_COLORS,
    fontFamily: 'system-ui, sans-serif',
  };
}

/**
 * 노드 색상 결정기 (군집 / 12대 정책 분야 / 최근 14일 트렌드 히트맵)
 */
export function resolveNodeRgb(node, colorBy, theme) {
  if (node.nodeType === 'document') {
    return node.impact_level === 'HIGH' ? theme.docHighRgb : theme.docNodeRgb;
  }
  if (colorBy === 'category') {
    const hex = theme.categoryColors[node.category];
    if (hex) return parseColorToRgb(hex);
    return theme.clusterRgb[(node.cluster || 0) % theme.clusterRgb.length];
  }
  if (colorBy === 'recency') {
    const ratio = node.recencyRatio || 0;
    if (ratio >= 0.6) return theme.isDark ? [251, 113, 133] : [225, 29, 72]; // 급상승
    if (ratio >= 0.3) return theme.isDark ? [251, 191, 36] : [217, 119, 6]; // 활성
    if (ratio > 0) return theme.isDark ? [96, 165, 250] : [37, 99, 235]; // 일반 최근
    return theme.isDark ? [100, 116, 139] : [148, 163, 184]; // 기준선
  }
  const idx = Math.abs(node.cluster || 0) % theme.clusterRgb.length;
  return theme.clusterRgb[idx];
}

/**
 * BFS 기반 Local Graph (Depth 1~3) 서브그래프 추출
 */
export function extractLocalSubgraph(nodes, edges, centerId, depth = 1) {
  if (!centerId) return { nodes, edges };
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(centerId)) return { nodes, edges };

  const adj = new Map();
  nodes.forEach((n) => adj.set(n.id, []));
  edges.forEach((e) => {
    const s = typeof e.source === 'object' ? e.source.id : e.source;
    const t = typeof e.target === 'object' ? e.target.id : e.target;
    if (adj.has(s) && adj.has(t)) {
      adj.get(s).push(t);
      adj.get(t).push(s);
    }
  });

  const visited = new Map([[centerId, 0]]);
  const queue = [centerId];
  while (queue.length > 0) {
    const curr = queue.shift();
    const d = visited.get(curr);
    if (d >= depth) continue;
    for (const nb of adj.get(curr) || []) {
      if (!visited.has(nb)) {
        visited.set(nb, d + 1);
        queue.push(nb);
      }
    }
  }

  const subNodes = nodes
    .filter((n) => visited.has(n.id))
    .map((n) => ({ ...n, hopDistance: visited.get(n.id) }));
  const subEdges = edges.filter((e) => {
    const s = typeof e.source === 'object' ? e.source.id : e.source;
    const t = typeof e.target === 'object' ? e.target.id : e.target;
    return visited.has(s) && visited.has(t);
  });

  return { nodes: subNodes, edges: subEdges };
}

/**
 * 백엔드 network payload + UI 필터/로컬/하이브리드/타임랩스 옵션을 정규화된 그래프 모델로 변환합니다.
 */
export function buildGraphModel(network, options = {}) {
  const {
    activeCluster = null,
    showOrphans = true,
    showDocNodes = false,
    localMode = false,
    localCenterId = null,
    localDepth = 1,
    timelapseCutoff = null,
  } = options;

  const rawKwNodes = network?.nodes || [];
  const rawKwEdges = network?.edges || [];
  const rawDocNodes = network?.doc_nodes || [];
  const rawDocEdges = network?.doc_edges || [];

  // 타임랩스용 전체 유효 날짜 목록 수집 (오름차순 정렬)
  const dateSet = new Set();
  rawKwNodes.forEach((n) => {
    if (n.first_seen) dateSet.add(n.first_seen);
  });
  rawKwEdges.forEach((e) => {
    if (e.first_seen) dateSet.add(e.first_seen);
  });
  if (showDocNodes) {
    rawDocNodes.forEach((dn) => {
      if (dn.first_seen) dateSet.add(dn.first_seen);
    });
  }
  const timelineDates = Array.from(dateSet).sort();

  if (rawKwNodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      adjacency: new Map(),
      timelineDates,
      maxCount: 1,
      maxEdgeWeight: 1,
      orphanCount: 0,
      docCount: 0,
    };
  }

  // 1. 그룹 + 날짜 필터
  let kwNodes = rawKwNodes;
  if (activeCluster !== null) {
    kwNodes = kwNodes.filter((n) => n.cluster === activeCluster);
  }
  if (timelapseCutoff) {
    kwNodes = kwNodes.filter((n) => !n.first_seen || n.first_seen <= timelapseCutoff);
  }

  const kwIdSet = new Set(kwNodes.map((n) => n.id));
  let kwEdges = rawKwEdges.filter((e) => {
    if (!kwIdSet.has(e.source) || !kwIdSet.has(e.target)) return false;
    if (timelapseCutoff && e.first_seen && e.first_seen > timelapseCutoff) return false;
    return true;
  });

  // 2. 정책 문서 하이브리드 노드 합치기 (Obsidian Notes + Tags)
  let combinedNodes = kwNodes.map((n) => ({
    ...n,
    nodeType: 'keyword',
  }));
  let combinedEdges = kwEdges.map((e) => ({
    ...e,
    edgeType: 'cooccurrence',
  }));

  let docCount = 0;
  if (showDocNodes && rawDocNodes.length > 0) {
    const validDocEdges = rawDocEdges.filter((de) => {
      if (!kwIdSet.has(de.target)) return false;
      if (timelapseCutoff && de.first_seen && de.first_seen > timelapseCutoff) return false;
      return true;
    });
    const activeDocIds = new Set(validDocEdges.map((de) => de.source));
    const filteredDocNodes = rawDocNodes.filter((dn) => {
      if (!activeDocIds.has(dn.id)) return false;
      if (timelapseCutoff && dn.first_seen && dn.first_seen > timelapseCutoff) return false;
      return true;
    });
    const finalDocIdSet = new Set(filteredDocNodes.map((dn) => dn.id));
    const finalDocEdges = validDocEdges.filter((de) => finalDocIdSet.has(de.source));

    docCount = filteredDocNodes.length;
    combinedNodes = [
      ...combinedNodes,
      ...filteredDocNodes.map((dn) => ({
        ...dn,
        count: Math.max(1, dn.degree || 1),
        centrality: dn.impact_level === 'HIGH' ? 35 : 12,
        nodeType: 'document',
      })),
    ];
    combinedEdges = [
      ...combinedEdges,
      ...finalDocEdges.map((de) => ({
        ...de,
        edgeType: 'mentions',
      })),
    ];
  }

  // 3. 차수 재계산 & 고립 노드 필터링
  const degMap = new Map();
  combinedNodes.forEach((n) => degMap.set(n.id, 0));
  combinedEdges.forEach((e) => {
    degMap.set(e.source, (degMap.get(e.source) || 0) + 1);
    degMap.set(e.target, (degMap.get(e.target) || 0) + 1);
  });

  const orphanCount = combinedNodes.filter(
    (n) => n.nodeType === 'keyword' && (degMap.get(n.id) || 0) === 0
  ).length;

  if (!showOrphans && combinedEdges.length > 0) {
    combinedNodes = combinedNodes.filter((n) => (degMap.get(n.id) || 0) > 0);
    const keep = new Set(combinedNodes.map((n) => n.id));
    combinedEdges = combinedEdges.filter((e) => keep.has(e.source) && keep.has(e.target));
  }

  // 4. Local Graph 모드 적용
  if (localMode && localCenterId) {
    const sub = extractLocalSubgraph(combinedNodes, combinedEdges, localCenterId, localDepth);
    combinedNodes = sub.nodes;
    combinedEdges = sub.edges;
  }

  // 5. 정규화 지표 계산 (반지름, 라벨 중요도, 인접 리스트)
  const maxCount = Math.max(
    ...combinedNodes.filter((n) => n.nodeType === 'keyword').map((n) => n.count || 1),
    1
  );
  const maxDeg = Math.max(...combinedNodes.map((n) => degMap.get(n.id) || 0), 1);
  const maxEdgeWeight = Math.max(...combinedEdges.map((e) => e.weight || 1), 1);

  const adjacency = new Map();
  combinedNodes.forEach((n) => adjacency.set(n.id, new Set()));
  combinedEdges.forEach((e) => {
    if (adjacency.has(e.source)) adjacency.get(e.source).add(e.target);
    if (adjacency.has(e.target)) adjacency.get(e.target).add(e.source);
  });

  const enrichedNodes = combinedNodes.map((n) => {
    const liveDegree = degMap.get(n.id) || 0;
    if (n.nodeType === 'document') {
      const baseRadius = n.impact_level === 'HIGH' ? 5.2 : 4.0;
      return {
        ...n,
        liveDegree,
        baseRadius,
        importance: n.impact_level === 'HIGH' ? 0.32 : 0.14,
        recencyRatio: 0,
      };
    }
    const countNorm = Math.sqrt((n.count || 1) / maxCount);
    const degNorm = Math.sqrt(liveDegree / maxDeg);
    const importance = Math.min(1, countNorm * 0.55 + degNorm * 0.45);
    const baseRadius = 4.6 + importance * 12.4;
    const recencyRatio = n.count > 0 ? Math.min(1, (n.recent_count || 0) / n.count) : 0;
    return {
      ...n,
      liveDegree,
      baseRadius,
      importance,
      recencyRatio,
    };
  });

  return {
    nodes: enrichedNodes,
    edges: combinedEdges,
    adjacency,
    timelineDates,
    maxCount,
    maxEdgeWeight,
    orphanCount,
    docCount,
  };
}
