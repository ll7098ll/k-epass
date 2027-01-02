/**
 * K-EPASS J.A.R.V.I.S. 상황실 지리 좌표 & 42채널 관제 레지스트리
 *
 * - 대한민국 중앙(세종·서울) + 16개 시도교육청 (광주·전남 통합교육청 반영)
 * - 해외 11개국 + 4대 국제기구/학술 허브 (world-atlas ISO-3166 numeric 매핑)
 * - 42개 전 수집 채널 정확한 발신 좌표 매핑 (SSE 실시간 아크·레이저 핑 용도)
 */

export const KOREA_HUB_COORDS = [127.289, 36.48]; // 세종 정부청사(교육부)
export const SEOUL_HUB_COORDS = [126.978, 37.5665]; // 서울(국회·언론·수도권 허브)

export const KOREA_REGION_NODES = [
  { id: '전국/중앙', label: '중앙 · 교육부', shortLabel: '중앙', scope: 'central', coords: [127.289, 36.48], code: 'KR-MOE', isHub: true, labelDir: 'right' },
  { id: '서울', label: '서울시교육청', shortLabel: '서울', scope: 'regional', coords: [126.978, 37.566], code: 'KR-11', labelDir: 'right', priorityBoost: 120 },
  { id: '경기', label: '경기도교육청', shortLabel: '경기', scope: 'regional', coords: [127.18, 37.26], code: 'KR-41', labelDir: 'right', priorityBoost: 80 },
  { id: '인천', label: '인천시교육청', shortLabel: '인천', scope: 'regional', coords: [126.705, 37.456], code: 'KR-28', labelDir: 'left', priorityBoost: 90 },
  { id: '강원', label: '강원도교육청', shortLabel: '강원', scope: 'regional', coords: [128.25, 37.82], code: 'KR-42', labelDir: 'right' },
  { id: '세종', label: '세종시교육청', shortLabel: '세종', scope: 'regional', coords: [127.258, 36.56], code: 'KR-36', labelDir: 'top' },
  { id: '대전', label: '대전시교육청', shortLabel: '대전', scope: 'regional', coords: [127.385, 36.32], code: 'KR-30', labelDir: 'bottom' },
  { id: '충북', label: '충북교육청', shortLabel: '충북', scope: 'regional', coords: [127.78, 36.82], code: 'KR-43', labelDir: 'right' },
  { id: '충남', label: '충남교육청', shortLabel: '충남', scope: 'regional', coords: [126.673, 36.659], code: 'KR-44', labelDir: 'left' },
  { id: '전북', label: '전북교육청', shortLabel: '전북', scope: 'regional', coords: [127.148, 35.82], code: 'KR-45', labelDir: 'left' },
  { id: '광주·전남', label: '광주전남통합교육청', shortLabel: '광주·전남', scope: 'regional', coords: [126.851, 35.02], code: 'KR-29/46', labelDir: 'right', priorityBoost: 95 },
  { id: '대구', label: '대구시교육청 (군위 통합)', shortLabel: '대구', scope: 'regional', coords: [128.59, 36.02], code: 'KR-27', labelDir: 'left', priorityBoost: 95 },
  { id: '경북', label: '경북교육청', shortLabel: '경북', scope: 'regional', coords: [128.92, 36.62], code: 'KR-47', labelDir: 'right' },
  { id: '경남', label: '경남교육청', shortLabel: '경남', scope: 'regional', coords: [128.22, 35.34], code: 'KR-48', labelDir: 'left' },
  { id: '울산', label: '울산시교육청', shortLabel: '울산', scope: 'regional', coords: [129.311, 35.55], code: 'KR-31', labelDir: 'right' },
  { id: '부산', label: '부산시교육청', shortLabel: '부산', scope: 'regional', coords: [129.075, 35.16], code: 'KR-26', labelDir: 'right', priorityBoost: 100 },
  { id: '제주', label: '제주도교육청', shortLabel: '제주', scope: 'regional', coords: [126.531, 33.489], code: 'KR-49', labelDir: 'right', priorityBoost: 85 },
];

export const GLOBAL_REGION_NODES = [
  { id: '대한민국', filterValue: '전국/중앙', label: '대한민국 (K-EPASS 허브)', shortLabel: 'KOREA', scope: 'central', coords: [127.289, 36.48], isoNumeric: '410', code: 'KR', isHub: true, labelDir: 'left' },
  { id: '해외/미국', filterValue: '해외/미국', label: '미국 교육부 · Brookings', shortLabel: 'USA', scope: 'global', coords: [-77.036, 38.907], isoNumeric: '840', code: 'US', labelDir: 'left' },
  { id: '해외/영국', filterValue: '해외/영국', label: '영국 교육부 (DfE)', shortLabel: 'UK', scope: 'global', coords: [-0.127, 51.507], isoNumeric: '826', code: 'GB', labelDir: 'left' },
  { id: '해외/일본', filterValue: '해외/일본', label: '일본 문부과학성 (MEXT)', shortLabel: 'JPN', scope: 'global', coords: [139.753, 35.676], isoNumeric: '392', code: 'JP', labelDir: 'right' },
  { id: '해외/에스토니아', filterValue: '해외/에스토니아', label: '에스토니아 교육부', shortLabel: 'EST', scope: 'global', coords: [24.753, 59.437], isoNumeric: '233', code: 'EE', labelDir: 'right' },
  { id: '해외/핀란드', filterValue: '해외/핀란드', label: '핀란드 교육청 (EDUFI)', shortLabel: 'FIN', scope: 'global', coords: [24.938, 60.169], isoNumeric: '246', code: 'FI', labelDir: 'top' },
  { id: '해외/호주', filterValue: '해외/호주', label: '호주 연방 교육부', shortLabel: 'AUS', scope: 'global', coords: [149.13, -35.28], isoNumeric: '036', code: 'AU', labelDir: 'right' },
  { id: '해외/싱가포르', filterValue: '해외/싱가포르', label: '싱가포르 교육부 (MOE)', shortLabel: 'SGP', scope: 'global', coords: [103.819, 1.352], isoNumeric: '702', code: 'SG', labelDir: 'left' },
  { id: '해외/캐나다', filterValue: '해외/캐나다', label: '캐나다 교육협의회', shortLabel: 'CAN', scope: 'global', coords: [-75.697, 45.421], isoNumeric: '124', code: 'CA', labelDir: 'top' },
  { id: '해외/독일', filterValue: '해외/독일', label: '독일 교육연구부 (BMBF)', shortLabel: 'DEU', scope: 'global', coords: [13.405, 52.52], isoNumeric: '276', code: 'DE', labelDir: 'right' },
  { id: '국제기구/OECD', filterValue: '국제기구/OECD', label: 'OECD 교육국 (파리)', shortLabel: 'OECD', scope: 'global', coords: [2.27, 48.861], isoNumeric: '250', code: 'OECD', isOrg: true, labelDir: 'left' },
  { id: '국제기구/UNESCO', filterValue: '국제기구/UNESCO', label: '유네스코 교육 (파리)', shortLabel: 'UNESCO', scope: 'global', coords: [2.306, 48.849], isoNumeric: '250', code: 'UNESCO', isOrg: true, labelDir: 'bottom' },
  { id: '국제기구/WorldBank', filterValue: '국제기구/WorldBank', label: 'World Bank Education', shortLabel: 'WB', scope: 'global', coords: [-77.042, 38.899], isoNumeric: '840', code: 'WB', isOrg: true, labelDir: 'bottom' },
  { id: '국제기구/학술', filterValue: '국제기구/학술', label: 'arXiv 교육·AI 학술', shortLabel: 'arXiv', scope: 'global', coords: [-76.483, 42.448], isoNumeric: '840', code: 'ARXIV', isOrg: true, labelDir: 'right' },
];

/**
 * 42개 전 수집 채널 레지스트리 (7x6 LED 헬스 매트릭스 + 지도 레이저 핑 연동)
 */
export const ALL_42_CHANNELS = [
  // 공식 보도자료 - 중앙 (1)
  { source_name: '교육부', short: '교육부', region: '전국/중앙', doc_type: 'press', coords: [127.289, 36.48] },
  // 공식 보도자료 - 16개 시도교육청 (16)
  { source_name: '서울시교육청', short: '서울청', region: '서울', doc_type: 'press', coords: [126.968, 37.568] },
  { source_name: '경기도교육청', short: '경기청', region: '경기', doc_type: 'press', coords: [127.055, 37.291] },
  { source_name: '인천시교육청', short: '인천청', region: '인천', doc_type: 'press', coords: [126.705, 37.456] },
  { source_name: '부산시교육청', short: '부산청', region: '부산', doc_type: 'press', coords: [129.075, 35.18] },
  { source_name: '대구시교육청', short: '대구청', region: '대구', doc_type: 'press', coords: [128.601, 35.871] },
  { source_name: '울산시교육청', short: '울산청', region: '울산', doc_type: 'press', coords: [129.311, 35.539] },
  { source_name: '대전시교육청', short: '대전청', region: '대전', doc_type: 'press', coords: [127.385, 36.35] },
  { source_name: '세종시교육청', short: '세종청', region: '세종', doc_type: 'press', coords: [127.258, 36.504] },
  { source_name: '강원도교육청', short: '강원청', region: '강원', doc_type: 'press', coords: [128.155, 37.822] },
  { source_name: '충북교육청', short: '충북청', region: '충북', doc_type: 'press', coords: [127.73, 36.735] },
  { source_name: '충남교육청', short: '충남청', region: '충남', doc_type: 'press', coords: [126.673, 36.659] },
  { source_name: '전북교육청', short: '전북청', region: '전북', doc_type: 'press', coords: [127.148, 35.82] },
  { source_name: '광주전남통합교육청', short: '광전청', region: '광주·전남', doc_type: 'press', coords: [126.851, 35.06] },
  { source_name: '경북교육청', short: '경북청', region: '경북', doc_type: 'press', coords: [128.729, 36.576] },
  { source_name: '경남교육청', short: '경남청', region: '경남', doc_type: 'press', coords: [128.25, 35.34] },
  { source_name: '제주도교육청', short: '제주청', region: '제주', doc_type: 'press', coords: [126.531, 33.489] },
  // 공식 보도자료 - 해외 11개 기관 (11)
  { source_name: '영국 교육부 (DfE)', short: 'UK DfE', region: '해외/영국', doc_type: 'press', coords: [-0.127, 51.507] },
  { source_name: '미국 교육부 (ED)', short: 'US ED', region: '해외/미국', doc_type: 'press', coords: [-77.036, 38.907] },
  { source_name: 'OECD 교육국 (OECD)', short: 'OECD', region: '국제기구/OECD', doc_type: 'press', coords: [2.27, 48.861] },
  { source_name: '유네스코 교육 (UNESCO)', short: 'UNESCO', region: '국제기구/UNESCO', doc_type: 'press', coords: [2.306, 48.849] },
  { source_name: '호주 연방 교육부', short: 'AU ED', region: '해외/호주', doc_type: 'press', coords: [149.13, -35.28] },
  { source_name: '싱가포르 교육부 (MOE)', short: 'SG MOE', region: '해외/싱가포르', doc_type: 'press', coords: [103.819, 1.352] },
  { source_name: '일본 문부과학성 (MEXT)', short: 'JP MEXT', region: '해외/일본', doc_type: 'press', coords: [139.753, 35.676] },
  { source_name: '캐나다 교육협의회', short: 'CA EDU', region: '해외/캐나다', doc_type: 'press', coords: [-75.697, 45.421] },
  { source_name: '핀란드 교육청 (EDUFI)', short: 'FI EDUFI', region: '해외/핀란드', doc_type: 'press', coords: [24.938, 60.169] },
  { source_name: '독일 교육연구부 (BMBF)', short: 'DE BMBF', region: '해외/독일', doc_type: 'press', coords: [13.405, 52.52] },
  { source_name: '에스토니아 교육부', short: 'EE EDU', region: '해외/에스토니아', doc_type: 'press', coords: [24.753, 59.437] },
  // 국책연구기관 (4)
  { source_name: '한국교육개발원 (KEDI)', short: 'KEDI', region: '전국/중앙', doc_type: 'research', coords: [127.538, 36.906] },
  { source_name: '한국교육과정평가원 (KICE)', short: 'KICE', region: '전국/중앙', doc_type: 'research', coords: [127.532, 36.902] },
  { source_name: '한국교육학술정보원 (KERIS)', short: 'KERIS', region: '전국/중앙', doc_type: 'research', coords: [128.725, 35.878] },
  { source_name: '한국직업능력연구원 (KRIVET)', short: 'KRIVET', region: '전국/중앙', doc_type: 'research', coords: [127.295, 36.495] },
  // 교육 전문언론 (4)
  { source_name: '한국교육신문', short: '한교신', region: '전국/중앙', doc_type: 'media', coords: [127.024, 37.479] },
  { source_name: '에듀프레스', short: '에듀프', region: '전국/중앙', doc_type: 'media', coords: [126.978, 37.566] },
  { source_name: '한국대학신문', short: '대학신', region: '전국/중앙', doc_type: 'media', coords: [126.915, 37.549] },
  { source_name: '베리타스알파', short: '베리타', region: '전국/중앙', doc_type: 'media', coords: [127.036, 37.501] },
  // 정책·입법 (3)
  { source_name: '대한민국 정책브리핑 (교육)', short: '정책브', region: '전국/중앙', doc_type: 'legislation', coords: [127.289, 36.48] },
  { source_name: '국회 교육위원회 의안·입법', short: '국회위', region: '전국/중앙', doc_type: 'legislation', coords: [126.914, 37.532] },
  { source_name: '교육부 법령·행정예고', short: '법령예', region: '전국/중앙', doc_type: 'legislation', coords: [127.289, 36.48] },
  // 해외·학술 (3)
  { source_name: 'arXiv 교육·AI 논문', short: 'arXiv', region: '국제기구/학술', doc_type: 'academic', coords: [-76.483, 42.448] },
  { source_name: 'World Bank Education', short: 'WorldBk', region: '국제기구/WorldBank', doc_type: 'academic', coords: [-77.042, 38.899] },
  { source_name: 'Brookings 교육정책연구소', short: 'Brooking', region: '해외/미국', doc_type: 'academic', coords: [-77.043, 38.909] },
];

const KOREA_NODE_MAP = new Map(KOREA_REGION_NODES.map((n) => [n.id, n]));
const GLOBAL_NODE_MAP = new Map(GLOBAL_REGION_NODES.map((n) => [n.id, n]));
const CHANNEL_MAP = new Map(ALL_42_CHANNELS.map((c) => [c.source_name, c]));

const ISO_TO_GLOBAL_NODE = new Map();
for (const node of GLOBAL_REGION_NODES) {
  if (node.isoNumeric && !node.isOrg) {
    ISO_TO_GLOBAL_NODE.set(node.isoNumeric, node);
  }
}

/**
 * 통계청(KOSTAT) 17개 시도 명칭/영문명을 K-EPASS 16개 관할 권역으로 매핑
 * - 광주광역시 + 전라남도 -> '광주·전남' 통합교육청 권역으로 연동
 */
const PROVINCE_TO_KEPASS = {
  서울특별시: '서울',
  Seoul: '서울',
  부산광역시: '부산',
  Busan: '부산',
  대구광역시: '대구',
  Daegu: '대구',
  인천광역시: '인천',
  Incheon: '인천',
  광주광역시: '광주·전남',
  Gwangju: '광주·전남',
  대전광역시: '대전',
  Daejeon: '대전',
  울산광역시: '울산',
  Ulsan: '울산',
  세종특별자치시: '세종',
  Sejong: '세종',
  경기도: '경기',
  'Gyeonggi-do': '경기',
  강원도: '강원',
  강원특별자치도: '강원',
  'Gangwon-do': '강원',
  충청북도: '충북',
  'Chungcheongbuk-do': '충북',
  충청남도: '충남',
  'Chungcheongnam-do': '충남',
  전라북도: '전북',
  전북특별자치도: '전북',
  'Jeollabuk-do': '전북',
  전라남도: '광주·전남',
  'Jeollanam-do': '광주·전남',
  경상북도: '경북',
  'Gyeongsangbuk-do': '경북',
  경상남도: '경남',
  'Gyeongsangnam-do': '경남',
  제주특별자치도: '제주',
  'Jeju-do': '제주',
};

export function mapProvinceFeatureToKepassRegion(properties = {}) {
  if (properties.id) return properties.id;
  const name = properties.name || properties.NAME_1 || properties.CTP_KOR_NM || '';
  const eng = properties.name_eng || properties.NAME_ENG || '';
  return PROVINCE_TO_KEPASS[name] || PROVINCE_TO_KEPASS[eng] || name || '';
}

export function mapIsoNumericToGlobalNode(isoId) {
  if (isoId == null) return null;
  const padded = String(isoId).padStart(3, '0');
  return ISO_TO_GLOBAL_NODE.get(padded) || null;
}

export function resolveRegionNode(regionName) {
  if (!regionName) return KOREA_NODE_MAP.get('전국/중앙');
  if (KOREA_NODE_MAP.has(regionName)) return KOREA_NODE_MAP.get(regionName);
  if (GLOBAL_NODE_MAP.has(regionName)) return GLOBAL_NODE_MAP.get(regionName);
  for (const [key, node] of KOREA_NODE_MAP.entries()) {
    if (regionName.includes(key)) return node;
  }
  for (const [key, node] of GLOBAL_NODE_MAP.entries()) {
    if (regionName.includes(key) || key.includes(regionName)) return node;
  }
  return KOREA_NODE_MAP.get('전국/중앙');
}

export function resolveChannelMeta(sourceName, fallbackRegion = null) {
  if (sourceName && CHANNEL_MAP.has(sourceName)) {
    return CHANNEL_MAP.get(sourceName);
  }
  if (sourceName) {
    const lower = sourceName.toLowerCase();
    for (const ch of ALL_42_CHANNELS) {
      if (lower.includes(ch.source_name.toLowerCase()) || ch.source_name.toLowerCase().includes(lower)) {
        return ch;
      }
    }
  }
  const node = resolveRegionNode(fallbackRegion);
  return {
    source_name: sourceName || node.label,
    short: node.shortLabel,
    region: node.id,
    doc_type: 'press',
    coords: node.coords,
  };
}

export function isGlobalRegion(region) {
  if (!region) return false;
  return region === '해외' || region.startsWith('해외/') || region.startsWith('국제기구/');
}

export function formatCoordinates(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return '--.--°N · ---.--°E';
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(2)}°${ns} · ${Math.abs(lon).toFixed(2)}°${ew}`;
}
