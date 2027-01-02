import {
  geoMercator,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  geoGraticule10,
  geoInterpolate,
  geoDistance,
  geoContains,
} from 'd3-geo';
import {
  KOREA_HUB_COORDS,
  KOREA_REGION_NODES,
  GLOBAL_REGION_NODES,
  mapProvinceFeatureToKepassRegion,
  mapIsoNumericToGlobalNode,
} from '../../data/geo/geoRegistry';

export function readMapTheme() {
  if (typeof window === 'undefined') {
    return {
      isDark: false,
      ocean: '#e7f0f8',
      oceanDeep: '#dbe7f3',
      land: '#f8fbfe',
      landHover: '#dfeeff',
      landStroke: 'rgba(34, 88, 152, 0.28)',
      graticule: 'rgba(34, 88, 152, 0.09)',
      accent: '#0c63d6',
      cyan: '#0284c7',
      signal: '#059669',
      warm: '#d97706',
      alert: '#dc2626',
      label: '#0f2440',
      labelHalo: 'rgba(244, 249, 254, 0.92)',
      globeRim: 'rgba(12, 99, 214, 0.34)',
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const get = (name, fb) => styles.getPropertyValue(name).trim() || fb;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    isDark,
    ocean: get('--map-ocean', isDark ? '#070d17' : '#e7f0f8'),
    oceanDeep: get('--map-ocean-deep', isDark ? '#040810' : '#dbe7f3'),
    land: get('--map-land', isDark ? '#111d2e' : '#f8fbfe'),
    landHover: get('--map-land-hover', isDark ? '#192d46' : '#dfeeff'),
    landStroke: get('--map-land-stroke', isDark ? 'rgba(56,189,248,0.34)' : 'rgba(34,88,152,0.28)'),
    graticule: get('--map-graticule', isDark ? 'rgba(56,189,248,0.08)' : 'rgba(34,88,152,0.09)'),
    accent: get('--map-accent', isDark ? '#38bdf8' : '#0c63d6'),
    cyan: get('--map-cyan', isDark ? '#22d3ee' : '#0284c7'),
    signal: get('--map-signal', isDark ? '#34d399' : '#059669'),
    warm: get('--map-warm', isDark ? '#fbbf24' : '#d97706'),
    alert: get('--map-alert', isDark ? '#f87171' : '#dc2626'),
    label: get('--map-label', isDark ? '#e2f1ff' : '#0f2440'),
    labelHalo: get('--map-label-halo', isDark ? 'rgba(7,13,23,0.92)' : 'rgba(244,249,254,0.92)'),
    globeRim: get('--map-globe-rim', isDark ? 'rgba(56,189,248,0.45)' : 'rgba(12,99,214,0.34)'),
  };
}

function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return [12, 99, 214];
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [12, 99, 214];
}

function rgbaFromHex(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 현재 뷰 모드(korea | world | globe)와 카메라 상태에 맞는 d3-geo 투영 객체를 생성합니다.
 */
export function buildProjection({ mapMode, width, height, koreaGeo, worldGeo, camera }) {
  const safeW = Math.max(240, width);
  const safeH = Math.max(220, height);

  if (mapMode === 'korea') {
    const padTop = 78;
    const padBottom = 104;
    const padX = Math.max(28, safeW * 0.08);
    const proj = geoMercator();
    if (koreaGeo) {
      proj.fitExtent(
        [
          [padX, padTop],
          [safeW - padX, safeH - padBottom],
        ],
        koreaGeo
      );
    } else {
      proj.center([127.8, 35.9]).scale(safeH * 7.5).translate([safeW / 2, safeH / 2]);
    }
    const baseScale = proj.scale();
    const [tx, ty] = proj.translate();
    const zoom = camera.zoom || 1;
    const cx = safeW * 0.5;
    const cy = safeH * 0.48;
    proj
      .scale(baseScale * zoom)
      .translate([
        cx + (tx - cx) * zoom + (camera.panX || 0),
        cy + (ty - cy) * zoom + (camera.panY || 0),
      ]);
    return proj;
  }

  if (mapMode === 'globe') {
    const radius = Math.min(safeW * 0.4, (safeH - 120) * 0.44) * (camera.globeZoom || 1);
    return geoOrthographic()
      .scale(Math.max(95, radius))
      .translate([safeW * 0.5, safeH * 0.46])
      .rotate([camera.rotLon, camera.rotLat, 0])
      .clipAngle(90);
  }

  // world flat tactical map
  const padTop = 56;
  const padBottom = 100;
  const padX = 20;
  const proj = geoNaturalEarth1();
  if (worldGeo) {
    proj.fitExtent(
      [
        [padX, padTop],
        [safeW - padX, safeH - padBottom],
      ],
      worldGeo
    );
  } else {
    proj.scale(safeW / 5.4).translate([safeW * 0.5, safeH * 0.48]);
  }
  const baseScale = proj.scale();
  const [tx, ty] = proj.translate();
  const zoom = camera.worldZoom || 1;
  const cx = safeW * 0.5;
  const cy = safeH * 0.48;
  proj
    .scale(baseScale * zoom)
    .translate([
      cx + (tx - cx) * zoom + (camera.worldPanX || 0),
      cy + (ty - cy) * zoom + (camera.worldPanY || 0),
    ]);
  return proj;
}

/**
 * 3D 글로브에서 좌표가 현재 가시 반구(앞면)에 있는지 판별합니다.
 */
export function isCoordVisibleOnGlobe(coords, rotLon, rotLat) {
  const center = [-rotLon, -rotLat];
  return geoDistance(coords, center) < Math.PI * 0.5 - 0.03;
}

/**
 * 투영된 화면 좌표 기준으로 노드/폴리곤 히트테스트를 수행합니다.
 */
export function pickMapTarget({ mx, my, mapMode, projection, camera, koreaGeo, worldGeo }) {
  const nodes = mapMode === 'korea' ? KOREA_REGION_NODES : GLOBAL_REGION_NODES;

  // 1. 노드 마커 우선 판정 (밀집 지역·국제기구 정밀 클릭 보장)
  let bestNode = null;
  let bestDist = 20;
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (mapMode === 'globe' && !isCoordVisibleOnGlobe(node.coords, camera.rotLon, camera.rotLat)) {
      continue;
    }
    const pt = projection(node.coords);
    if (!pt) continue;
    const d = Math.hypot(pt[0] - mx, pt[1] - my);
    const hitR = node.isHub ? 22 : 17;
    if (d < hitR && d < bestDist) {
      bestDist = d;
      bestNode = {
        id: node.id,
        filterValue: node.filterValue || node.id,
        label: node.label,
        shortLabel: node.shortLabel,
        coords: node.coords,
        screenX: pt[0],
        screenY: pt[1],
        scope: node.scope,
      };
    }
  }
  if (bestNode) return bestNode;

  // 2. 폴리곤 내부 판정 (geoContains)
  if (!projection.invert) return null;
  const lonLat = projection.invert([mx, my]);
  if (!lonLat || !Number.isFinite(lonLat[0]) || !Number.isFinite(lonLat[1])) return null;

  if (mapMode === 'korea' && koreaGeo) {
    for (let i = 0; i < koreaGeo.features.length; i += 1) {
      const feat = koreaGeo.features[i];
      if (geoContains(feat, lonLat)) {
        const regId = mapProvinceFeatureToKepassRegion(feat.properties);
        const node = KOREA_REGION_NODES.find((n) => n.id === regId);
        if (node) {
          const pt = projection(node.coords) || [mx, my];
          return {
            id: node.id,
            filterValue: node.id,
            label: node.label,
            shortLabel: node.shortLabel,
            coords: node.coords,
            screenX: pt[0],
            screenY: pt[1],
            scope: node.scope,
          };
        }
      }
    }
  }

  if ((mapMode === 'world' || mapMode === 'globe') && worldGeo) {
    if (mapMode === 'globe' && !isCoordVisibleOnGlobe(lonLat, camera.rotLon, camera.rotLat)) {
      return null;
    }
    for (let i = 0; i < worldGeo.features.length; i += 1) {
      const feat = worldGeo.features[i];
      if (geoContains(feat, lonLat)) {
        const node = mapIsoNumericToGlobalNode(feat.id);
        if (node) {
          const pt = projection(node.coords) || [mx, my];
          return {
            id: node.id,
            filterValue: node.filterValue || node.id,
            label: node.label,
            shortLabel: node.shortLabel,
            coords: node.coords,
            screenX: pt[0],
            screenY: pt[1],
            scope: node.scope,
          };
        }
      }
    }
  }

  return null;
}

const GRATICULE = geoGraticule10();

/**
 * 60fps High-DPI 전술 상황실 지도 프레임 렌더러.
 */
export function renderTacticalMap(ctx, width, height, state) {
  const {
    mapMode,
    theme,
    projection,
    camera,
    koreaGeo,
    worldGeo,
    regionCounts,
    regionHighCounts,
    hoveredId,
    lockedId,
    highlightedRegions,
    cursorPos,
    showArcs,
    showSweep,
    pulses,
    nowMs,
    shouldAnimate,
  } = state;

  const path = geoPath(projection, ctx);
  const tSec = nowMs * 0.001;

  // 1. 배경 해양/방사형 HUD 그라데이션
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    24,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72
  );
  bgGrad.addColorStop(0, theme.ocean);
  bgGrad.addColorStop(1, theme.oceanDeep);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 미세 전술 닷/격자 텍스처
  ctx.save();
  ctx.fillStyle = theme.graticule;
  const gridStep = 36;
  for (let gx = 18; gx < width; gx += gridStep) {
    for (let gy = 18; gy < height; gy += gridStep) {
      ctx.fillRect(gx, gy, 1.2, 1.2);
    }
  }
  ctx.restore();

  // 최대 건수 계산 (히트맵 정규화)
  const nodes = mapMode === 'korea' ? KOREA_REGION_NODES : GLOBAL_REGION_NODES;
  let maxCount = 1;
  for (const n of nodes) {
    if (n.isHub) continue;
    const c = regionCounts.get(n.id) || 0;
    if (c > maxCount) maxCount = c;
  }

  // 2. 투영별 베이스맵 렌더링
  if (mapMode === 'globe') {
    const [cx, cy] = projection.translate();
    const r = projection.scale();

    // 외곽 대기 글로우
    const rimGrad = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.18);
    rimGrad.addColorStop(0, rgbaFromHex(theme.accent, theme.isDark ? 0.14 : 0.09));
    rimGrad.addColorStop(0.55, rgbaFromHex(theme.accent, theme.isDark ? 0.07 : 0.04));
    rimGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // 지구본 구체 표면
    const sphereGrad = ctx.createRadialGradient(
      cx - r * 0.28,
      cy - r * 0.28,
      r * 0.1,
      cx,
      cy,
      r
    );
    sphereGrad.addColorStop(0, theme.isDark ? '#102238' : '#f2f8fe');
    sphereGrad.addColorStop(0.75, theme.isDark ? '#091423' : '#dceaf8');
    sphereGrad.addColorStop(1, theme.isDark ? '#050b14' : '#c6dcf3');
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // 구체 외곽 테두리 + HUD 회전 눈금 링
    ctx.strokeStyle = theme.globeRim;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(shouldAnimate ? tSec * 0.06 : 0);
    ctx.strokeStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.22 : 0.18);
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 9]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 경위선(Graticule)
  if (mapMode === 'world' || mapMode === 'globe') {
    ctx.beginPath();
    path(GRATICULE);
    ctx.strokeStyle = theme.graticule;
    ctx.lineWidth = 0.75;
    ctx.stroke();
  }

  // 3. 행정경계 / 국가 폴리곤 Choropleth
  if (mapMode === 'korea' && koreaGeo) {
    // 은은한 한국 본토 드롭 섀도우 (광학 부유감)
    ctx.save();
    ctx.shadowColor = theme.isDark ? 'rgba(56, 189, 248, 0.18)' : 'rgba(12, 99, 214, 0.14)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    path(koreaGeo);
    ctx.fillStyle = theme.land;
    ctx.fill();
    ctx.restore();

    for (let i = 0; i < koreaGeo.features.length; i += 1) {
      const feat = koreaGeo.features[i];
      const regId = mapProvinceFeatureToKepassRegion(feat.properties);
      const count = regionCounts.get(regId) || 0;
      const highCnt = regionHighCounts.get(regId) || 0;
      const isHovered = hoveredId === regId;
      const isLocked = lockedId === regId;
      const isCrossHighlighted = highlightedRegions && highlightedRegions.has(regId);

      const intensity = count > 0 ? Math.min(1, 0.16 + (count / maxCount) * 0.72) : 0;

      ctx.beginPath();
      path(feat);

      if (isLocked) {
        ctx.fillStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.44 : 0.32);
      } else if (isHovered) {
        ctx.fillStyle = theme.landHover;
      } else if (isCrossHighlighted) {
        ctx.fillStyle = rgbaFromHex(theme.warm, theme.isDark ? 0.36 : 0.28);
      } else if (count > 0) {
        const baseHex = highCnt > 0 && count <= 14 ? theme.accent : theme.accent;
        ctx.fillStyle = rgbaFromHex(baseHex, intensity * (theme.isDark ? 0.34 : 0.24));
      } else {
        ctx.fillStyle = theme.land;
      }
      ctx.fill();

      ctx.strokeStyle = isLocked
        ? theme.accent
        : isHovered
          ? theme.cyan
          : isCrossHighlighted
            ? theme.warm
            : theme.landStroke;
      ctx.lineWidth = isLocked ? 2 : isHovered ? 1.5 : 0.9;
      ctx.stroke();
    }
  } else if ((mapMode === 'world' || mapMode === 'globe') && worldGeo) {
    for (let i = 0; i < worldGeo.features.length; i += 1) {
      const feat = worldGeo.features[i];
      const globalNode = mapIsoNumericToGlobalNode(feat.id);
      const regId = globalNode?.id || null;
      const count = regId ? regionCounts.get(regId) || 0 : 0;
      const isHovered = regId && hoveredId === regId;
      const isLocked = regId && lockedId === regId;
      const isCrossHighlighted = regId && highlightedRegions && highlightedRegions.has(regId);

      ctx.beginPath();
      path(feat);

      if (globalNode?.isHub) {
        ctx.fillStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.56 : 0.46);
      } else if (isLocked) {
        ctx.fillStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.48 : 0.38);
      } else if (isHovered) {
        ctx.fillStyle = theme.landHover;
      } else if (isCrossHighlighted) {
        ctx.fillStyle = rgbaFromHex(theme.warm, theme.isDark ? 0.42 : 0.32);
      } else if (count > 0) {
        const intensity = Math.min(1, 0.2 + (count / maxCount) * 0.65);
        ctx.fillStyle = rgbaFromHex(theme.signal, intensity * (theme.isDark ? 0.44 : 0.34));
      } else {
        ctx.fillStyle = theme.land;
      }
      ctx.fill();

      ctx.strokeStyle = isLocked
        ? theme.accent
        : isHovered
          ? theme.cyan
          : globalNode
            ? rgbaFromHex(globalNode.isHub ? theme.accent : theme.signal, 0.55)
            : theme.landStroke;
      ctx.lineWidth = isLocked ? 1.6 : globalNode ? 1 : 0.55;
      ctx.stroke();
    }
  }

  // 4. 은은한 레이더 스윕 (한국 중심 허브)
  if (showSweep && mapMode === 'korea') {
    const hubPt = projection(KOREA_HUB_COORDS);
    if (hubPt) {
      const sweepR = Math.min(width, height) * 0.36;
      const angle = shouldAnimate ? (tSec * 0.55) % (Math.PI * 2) : -Math.PI * 0.35;

      // 동심원 거리 링
      ctx.save();
      ctx.strokeStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.12 : 0.1);
      ctx.lineWidth = 0.8;
      [0.33, 0.66, 1].forEach((ratio) => {
        ctx.beginPath();
        ctx.arc(hubPt[0], hubPt[1], sweepR * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      // 회전 부채꼴 빔
      if (shouldAnimate) {
        const beamSpan = 0.48;
        ctx.beginPath();
        ctx.moveTo(hubPt[0], hubPt[1]);
        ctx.arc(hubPt[0], hubPt[1], sweepR, angle - beamSpan, angle);
        ctx.closePath();
        const beamGrad = ctx.createRadialGradient(hubPt[0], hubPt[1], 4, hubPt[0], hubPt[1], sweepR);
        beamGrad.addColorStop(0, rgbaFromHex(theme.cyan, theme.isDark ? 0.18 : 0.12));
        beamGrad.addColorStop(1, rgbaFromHex(theme.cyan, 0.0));
        ctx.fillStyle = beamGrad;
        ctx.fill();

        // 선단 레이더 라인
        ctx.beginPath();
        ctx.moveTo(hubPt[0], hubPt[1]);
        ctx.lineTo(hubPt[0] + Math.cos(angle) * sweepR, hubPt[1] + Math.sin(angle) * sweepR);
        ctx.strokeStyle = rgbaFromHex(theme.cyan, theme.isDark ? 0.42 : 0.28);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 5. 데이터 연결 아크 & 비행 시그널 패킷
  if (showArcs) {
    const hubCoords = KOREA_HUB_COORDS;
    const hubPt = projection(hubCoords);

    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (node.isHub) continue;
      const count = regionCounts.get(node.id) || 0;
      const highCnt = regionHighCounts.get(node.id) || 0;
      if (count <= 0 && lockedId !== node.id && hoveredId !== node.id) continue;

      const isActiveArc =
        hoveredId === node.id ||
        lockedId === node.id ||
        (highlightedRegions && highlightedRegions.has(node.id));
      const arcColor =
        highCnt > 0 && isActiveArc
          ? theme.alert
          : mapMode === 'korea'
            ? theme.accent
            : theme.signal;

      if (mapMode === 'korea') {
        const dstPt = projection(node.coords);
        if (!hubPt || !dstPt) continue;
        const midX = (hubPt[0] + dstPt[0]) * 0.5;
        const midY = (hubPt[1] + dstPt[1]) * 0.5;
        const dist = Math.hypot(dstPt[0] - hubPt[0], dstPt[1] - hubPt[1]);
        const lift = Math.min(54, dist * 0.22);
        const ctrlX = midX + (dstPt[0] >= hubPt[0] ? lift * 0.35 : -lift * 0.35);
        const ctrlY = midY - lift;

        ctx.beginPath();
        ctx.moveTo(hubPt[0], hubPt[1]);
        ctx.quadraticCurveTo(ctrlX, ctrlY, dstPt[0], dstPt[1]);
        ctx.strokeStyle = rgbaFromHex(
          arcColor,
          isActiveArc ? (theme.isDark ? 0.78 : 0.72) : theme.isDark ? 0.22 : 0.18
        );
        ctx.lineWidth = isActiveArc ? 1.8 : 1;
        ctx.stroke();

        // 아크 위를 비행하는 시그널 패킷
        if (shouldAnimate && (isActiveArc || count >= 8)) {
          const speed = isActiveArc ? 0.42 : 0.22;
          const phase = (tSec * speed + i * 0.17) % 1;
          const inv = 1 - phase;
          const px = inv * inv * hubPt[0] + 2 * inv * phase * ctrlX + phase * phase * dstPt[0];
          const py = inv * inv * hubPt[1] + 2 * inv * phase * ctrlY + phase * phase * dstPt[1];

          ctx.beginPath();
          ctx.arc(px, py, isActiveArc ? 3.2 : 2.1, 0, Math.PI * 2);
          ctx.fillStyle = isActiveArc ? theme.cyan : arcColor;
          ctx.fill();
        }
      } else {
        // 글로벌/3D 글로브 대권항로(Geodesic) 아크
        const interp = geoInterpolate(node.coords, hubCoords);
        const steps = 28;
        const pts = [];
        for (let s = 0; s <= steps; s += 1) {
          const c = interp(s / steps);
          if (mapMode === 'globe' && !isCoordVisibleOnGlobe(c, camera.rotLon, camera.rotLat)) {
            pts.push(null);
            continue;
          }
          const p = projection(c);
          pts.push(p || null);
        }

        ctx.beginPath();
        let drawing = false;
        for (let s = 0; s < pts.length; s += 1) {
          const p = pts[s];
          if (!p) {
            drawing = false;
            continue;
          }
          if (!drawing) {
            ctx.moveTo(p[0], p[1]);
            drawing = true;
          } else {
            ctx.lineTo(p[0], p[1]);
          }
        }
        ctx.strokeStyle = rgbaFromHex(
          arcColor,
          isActiveArc ? (theme.isDark ? 0.88 : 0.78) : theme.isDark ? 0.3 : 0.24
        );
        ctx.lineWidth = isActiveArc ? 1.9 : 1.05;
        ctx.stroke();

        // 패킷 이동 (해외 기관 -> 한국 허브 방향)
        if (shouldAnimate) {
          const speed = isActiveArc ? 0.38 : 0.19;
          const phase = (tSec * speed + i * 0.23) % 1;
          const pktCoord = interp(phase);
          const vis =
            mapMode !== 'globe' || isCoordVisibleOnGlobe(pktCoord, camera.rotLon, camera.rotLat);
          if (vis) {
            const pp = projection(pktCoord);
            if (pp) {
              ctx.beginPath();
              ctx.arc(pp[0], pp[1], isActiveArc ? 3.5 : 2.3, 0, Math.PI * 2);
              ctx.fillStyle = isActiveArc ? theme.cyan : theme.signal;
              ctx.fill();
            }
          }
        }
      }
    }
  }

  // 6. 실시간 SSE / 채널 LED 레이저 핑 / 타임라인 소나 파동
  if (pulses && pulses.length > 0) {
    for (let i = 0; i < pulses.length; i += 1) {
      const p = pulses[i];
      const age = (nowMs - p.bornAt) / 1000;
      const duration = p.duration || 2.2;
      if (age < 0 || age > duration) continue;
      if (mapMode === 'globe' && !isCoordVisibleOnGlobe(p.coords, camera.rotLon, camera.rotLat)) {
        continue;
      }
      const pt = projection(p.coords);
      if (!pt) continue;
      const ratio = age / duration;
      const alpha = (1 - ratio) * 0.85;
      const color =
        p.tone === 'alert' ? theme.alert : p.tone === 'warm' ? theme.warm : p.tone === 'signal' ? theme.signal : theme.cyan;

      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 6 + ratio * 34, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaFromHex(color, alpha);
      ctx.lineWidth = 2 * (1 - ratio * 0.6);
      ctx.stroke();

      if (p.kind === 'laser') {
        // 채널 LED 호버 시 수직/수평 조준선 플래시
        ctx.save();
        ctx.strokeStyle = rgbaFromHex(color, alpha * 0.6);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(pt[0] - 28, pt[1]);
        ctx.lineTo(pt[0] + 28, pt[1]);
        ctx.moveTo(pt[0], pt[1] - 28);
        ctx.lineTo(pt[0], pt[1] + 28);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 7. 지역/국가 관제 비콘 노드 & 라벨 (2-Pass: 모든 비콘 먼저 그린 뒤 방향성 AABB 라벨을 최상단에 배치)
  const orderedNodes = [...nodes].sort((a, b) => {
    const pri = (n) =>
      (lockedId === n.id ? 1000 : 0) +
      (hoveredId === n.id ? 500 : 0) +
      (n.isHub ? 300 : 0) +
      (n.priorityBoost || 0) +
      (regionCounts.get(n.id) || 0);
    return pri(b) - pri(a);
  });

  const renderedBeacons = [];

  // Pass 7A: 모든 노드 비콘 & 조준 링 렌더링
  for (let i = 0; i < orderedNodes.length; i += 1) {
    const node = orderedNodes[i];
    if (mapMode === 'globe' && !isCoordVisibleOnGlobe(node.coords, camera.rotLon, camera.rotLat)) {
      continue;
    }
    const pt = projection(node.coords);
    if (!pt) continue;
    const [x, y] = pt;
    const count = regionCounts.get(node.id) || 0;
    const highCnt = regionHighCounts.get(node.id) || 0;
    const isHovered = hoveredId === node.id;
    const isLocked = lockedId === node.id;
    const isCross = highlightedRegions && highlightedRegions.has(node.id);

    const nodeColor = isLocked
      ? theme.accent
      : isCross
        ? theme.warm
        : highCnt > 0 && !node.isHub
          ? theme.alert
          : node.isHub
            ? theme.accent
            : mapMode === 'korea'
              ? theme.cyan
              : theme.signal;

    const baseR = node.isHub
      ? 6.2
      : Math.max(3.4, Math.min(8, 3.1 + Math.sqrt(Math.max(count, 1)) * 0.88));

    // 상시 호흡 펄스 링
    if (shouldAnimate && (node.isHub || highCnt > 0 || isLocked || isCross)) {
      const pulsePhase = (tSec * 0.75 + i * 0.21) % 1;
      ctx.beginPath();
      ctx.arc(x, y, baseR + 2 + pulsePhase * 13, 0, Math.PI * 2);
      ctx.strokeStyle = rgbaFromHex(nodeColor, (1 - pulsePhase) * (isLocked ? 0.75 : 0.45));
      ctx.lineWidth = isLocked ? 1.6 : 1.1;
      ctx.stroke();
    }

    // TARGET LOCKED 2중 회전 조준 링
    if (isLocked) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(shouldAnimate ? tSec * 0.9 : 0);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 11, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(shouldAnimate ? -tSec * 1.65 : 0.4);
      ctx.strokeStyle = theme.cyan;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 코어 마커
    ctx.beginPath();
    ctx.arc(x, y, baseR + (isHovered || isLocked ? 1.6 : 0), 0, Math.PI * 2);
    ctx.fillStyle = nodeColor;
    ctx.fill();
    ctx.strokeStyle = theme.isDark ? '#070d17' : '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 중앙 백색 스페큘러 도트
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.4, baseR * 0.36), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    renderedBeacons.push({ node, x, y, baseR, count, isHovered, isLocked, isCross, nodeColor });
  }

  // Pass 7B: 방향성(labelDir) AABB 충돌 회피 라벨 최상단 렌더링
  const labelBoxes = [];
  ctx.textBaseline = 'middle';
  for (let i = 0; i < renderedBeacons.length; i += 1) {
    const { node, x, y, baseR, count, isHovered, isLocked, isCross, nodeColor } = renderedBeacons[i];
    const showLabel = isLocked || isHovered || node.isHub || isCross || count > 0;
    if (!showLabel) continue;

    const labelText = count > 0 ? `${node.shortLabel} ${count}` : node.shortLabel;
    ctx.font = `${isLocked || isHovered || node.isHub ? '700' : '600'} ${isLocked || isHovered ? 11.5 : 10.5}px "Pretendard GOV Variable", "JetBrains Mono", sans-serif`;
    const tw = ctx.measureText(labelText).width + 10;
    const th = 16;

    const dir = node.labelDir || 'right';
    let lx = x + baseR + 7;
    let ly = y;
    if (dir === 'left') {
      lx = x - baseR - tw - 4;
    } else if (dir === 'top') {
      lx = x - tw * 0.5 + 2;
      ly = y - baseR - 12;
    } else if (dir === 'bottom') {
      lx = x - tw * 0.5 + 2;
      ly = y + baseR + 12;
    }

    const box = { x1: lx - 3, y1: ly - th / 2, x2: lx + tw, y2: ly + th / 2 };
    const collides =
      !isLocked &&
      !isHovered &&
      labelBoxes.some(
        (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
      );

    if (!collides) {
      labelBoxes.push(box);
      ctx.fillStyle = theme.labelHalo;
      ctx.beginPath();
      ctx.roundRect(lx - 3, ly - 8.5, tw, 17, 4);
      ctx.fill();

      if (isLocked || isHovered) {
        ctx.strokeStyle = rgbaFromHex(nodeColor, 0.55);
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.fillStyle = isLocked ? theme.accent : theme.label;
      ctx.fillText(labelText, lx + 2, ly + 0.5);
    }
  }

  // 8. 마우스 추적 J.A.R.V.I.S. 미세 십자 조준선 (Crosshair)
  if (cursorPos && cursorPos.x > 0 && cursorPos.y > 0) {
    ctx.save();
    ctx.strokeStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.16 : 0.13);
    ctx.lineWidth = 0.8;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(cursorPos.x, 0);
    ctx.lineTo(cursorPos.x, height);
    ctx.moveTo(0, cursorPos.y);
    ctx.lineTo(width, cursorPos.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // 조준 중심 브래킷
    const cr = 10;
    ctx.strokeStyle = rgbaFromHex(theme.accent, theme.isDark ? 0.5 : 0.4);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cursorPos.x, cursorPos.y, cr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
