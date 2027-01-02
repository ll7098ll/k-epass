/**
 * Obsidian-Grade High-DPI HTML5 Canvas 2D 렌더러
 *
 * 핵심 기법:
 * 1. 공간감 있는 닷 그리드 배경 (카메라 줌·패닝 동기화)
 * 2. 프레임 독립 Lerp 보간으로 부드러운 호버·선택 스포트라이트 전환
 * 3. Obsidian 시그니처 Text Fade Threshold (줌 배율 × 중요도 연동 라벨 페이드)
 * 4. 스크린 공간 우선순위 AABB 라벨 충돌 제거 (한글 텍스트 겹침 0%)
 * 5. 키워드 원형 노드 + 브리지 링 + 정책 문서 다이아몬드 노드 + 엣지 가중치 배지
 */

import { resolveNodeRgb, rgba } from './graphConfig';

export class GraphCanvasRenderer {
  constructor() {
    this.nodeVisuals = new Map(); // id -> { alpha, glow, scale }
    this.edgeVisuals = new Map(); // id -> { alpha, highlight }
  }

  resetVisuals() {
    this.nodeVisuals.clear();
    this.edgeVisuals.clear();
  }

  /**
   * 1 프레임 렌더링. 보간이 아직 진행 중이면 true 반환 (RAF 유지 판단용).
   */
  render(ctx, width, height, state) {
    const {
      nodes,
      links,
      camera,
      theme,
      settings,
      hoveredNodeId,
      selectedNodeId,
      hoveredEdgeId,
      selectedEdgeId,
      searchMatches,
      focusOneHop,
      focusTwoHop,
      maxEdgeWeight,
      dt,
      time = 0,
      ambientMotion = false,
    } = state;

    const lerpK = 1 - Math.exp(-Math.min(dt || 0.016, 0.05) * 13);
    let needsMoreFrames = Boolean(ambientMotion);

    // 1. 배경 채우기 + 미세 공간 닷 그리드
    ctx.save();
    ctx.fillStyle = theme.bgSurface;
    ctx.fillRect(0, 0, width, height);

    this._drawDotGrid(ctx, width, height, camera, theme);

    // 2. 월드 변환 적용
    ctx.translate(width * 0.5 + camera.x, height * 0.5 + camera.y);
    ctx.scale(camera.scale, camera.scale);

    const activeNodeId =
      hoveredNodeId && nodes.some((n) => n.id === hoveredNodeId)
        ? hoveredNodeId
        : selectedNodeId && nodes.some((n) => n.id === selectedNodeId)
          ? selectedNodeId
          : null;
    const activeEdgeId =
      hoveredEdgeId && links.some((l) => l.id === hoveredEdgeId)
        ? hoveredEdgeId
        : selectedEdgeId && links.some((l) => l.id === selectedEdgeId)
          ? selectedEdgeId
          : null;
    const hasFocus = Boolean(activeNodeId || activeEdgeId);
    const hasSearch = searchMatches && searchMatches.size > 0;

    // 엣지 밀도에 따른 자동 기본 투명도 보정 (헤어볼 방지)
    const baseEdgeAlpha = Math.max(
      0.13,
      Math.min(0.46, 15 / Math.sqrt(Math.max(links.length, 16)))
    );

    const highlightedEdges = [];
    const pulseEdges = [];

    // 3. 엣지 렌더링 (비강조 먼저 → 강조 나중에 그려 Z-Order 보장)
    for (let i = 0; i < links.length; i += 1) {
      const link = links[i];
      const s = link.source;
      const t = link.target;
      if (!s || !t) continue;

      const isEdgeActive = activeEdgeId === link.id;
      const touchesActiveNode =
        activeNodeId && (link.sourceId === activeNodeId || link.targetId === activeNodeId);
      const isTwoHopEdge =
        settings.showTwoHop &&
        activeNodeId &&
        !touchesActiveNode &&
        focusOneHop &&
        focusTwoHop &&
        ((focusOneHop.has(link.sourceId) && focusTwoHop.has(link.targetId)) ||
          (focusOneHop.has(link.targetId) && focusTwoHop.has(link.sourceId)));
      const matchesSearch =
        hasSearch && searchMatches.has(link.sourceId) && searchMatches.has(link.targetId);

      let targetAlpha = baseEdgeAlpha;
      let targetHighlight = 0;

      if (isEdgeActive || touchesActiveNode) {
        targetAlpha = isEdgeActive ? 0.96 : 0.82;
        targetHighlight = 1;
      } else if (isTwoHopEdge) {
        targetAlpha = 0.24;
        targetHighlight = 0.25;
      } else if (hasFocus) {
        targetAlpha = 0.045;
      } else if (hasSearch) {
        targetAlpha = matchesSearch ? 0.65 : 0.05;
        targetHighlight = matchesSearch ? 0.7 : 0;
      } else if (link.edgeType === 'mentions') {
        targetAlpha = baseEdgeAlpha * 0.72;
      }

      let vis = this.edgeVisuals.get(link.id);
      if (!vis) {
        vis = { alpha: targetAlpha, highlight: targetHighlight };
        this.edgeVisuals.set(link.id, vis);
      } else {
        const dA = targetAlpha - vis.alpha;
        const dH = targetHighlight - vis.highlight;
        if (Math.abs(dA) > 0.004 || Math.abs(dH) > 0.004) {
          vis.alpha += dA * lerpK;
          vis.highlight += dH * lerpK;
          needsMoreFrames = true;
        } else {
          vis.alpha = targetAlpha;
          vis.highlight = targetHighlight;
        }
      }

      if (vis.highlight > 0.45) {
        highlightedEdges.push({ link, vis, isEdgeActive, touchesActiveNode, idx: i });
      } else {
        this._drawEdge(ctx, link, vis, maxEdgeWeight, settings, theme, camera.scale, false);
        if (
          ambientMotion &&
          !hasFocus &&
          link.edgeType !== 'mentions' &&
          pulseEdges.length < 18 &&
          (link.weight || 1) >= Math.max(2, maxEdgeWeight * 0.32)
        ) {
          pulseEdges.push({ link, vis, idx: i, strong: false });
        }
      }
    }

    // 강조된 엣지를 최상위 레이어에 선명하게 렌더링
    for (let i = 0; i < highlightedEdges.length; i += 1) {
      const item = highlightedEdges[i];
      this._drawEdge(
        ctx,
        item.link,
        item.vis,
        maxEdgeWeight,
        settings,
        theme,
        camera.scale,
        item.isEdgeActive || item.touchesActiveNode
      );
      if (ambientMotion && i < 20) {
        pulseEdges.push({ link: item.link, vis: item.vis, idx: item.idx, strong: true });
      }
    }

    // 3.5. 홀로그래픽 광자 데이터 패킷 (Traveling Edge Pulses)
    if (ambientMotion && pulseEdges.length > 0) {
      this._drawEdgePulses(ctx, pulseEdges, settings, theme, camera.scale, time);
    }

    // 4. 노드 렌더링 + 라벨 후보 수집
    const labelCandidates = [];
    const focusedNodes = [];

    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      const isPrimary = n.id === hoveredNodeId || n.id === selectedNodeId;
      const isOneHop = focusOneHop && focusOneHop.has(n.id);
      const isTwoHop = settings.showTwoHop && focusTwoHop && focusTwoHop.has(n.id);
      const isSearchHit = hasSearch && searchMatches.has(n.id);

      let targetAlpha = 0.94;
      let targetGlow = n.is_bridge ? 0.34 : n.importance > 0.65 ? 0.22 : 0;
      let targetScale = 1.0;

      if (isPrimary) {
        targetAlpha = 1.0;
        targetGlow = 1.0;
        targetScale = 1.2;
      } else if (isOneHop) {
        targetAlpha = 0.98;
        targetGlow = 0.48;
        targetScale = 1.06;
      } else if (isTwoHop) {
        targetAlpha = 0.44;
        targetGlow = 0;
        targetScale = 0.98;
      } else if (hasFocus) {
        targetAlpha = 0.1;
        targetGlow = 0;
        targetScale = 0.94;
      } else if (hasSearch) {
        targetAlpha = isSearchHit ? 1.0 : 0.12;
        targetGlow = isSearchHit ? 0.9 : 0;
        targetScale = isSearchHit ? 1.16 : 0.94;
      }

      let vis = this.nodeVisuals.get(n.id);
      if (!vis) {
        vis = { alpha: targetAlpha, glow: targetGlow, scale: targetScale };
        this.nodeVisuals.set(n.id, vis);
      } else {
        const dA = targetAlpha - vis.alpha;
        const dG = targetGlow - vis.glow;
        const dS = targetScale - vis.scale;
        if (Math.abs(dA) > 0.004 || Math.abs(dG) > 0.004 || Math.abs(dS) > 0.004) {
          vis.alpha += dA * lerpK;
          vis.glow += dG * lerpK;
          vis.scale += dS * lerpK;
          needsMoreFrames = true;
        } else {
          vis.alpha = targetAlpha;
          vis.glow = targetGlow;
          vis.scale = targetScale;
        }
      }

      const rgb = resolveNodeRgb(n, settings.colorBy, theme);
      const radius = n.baseRadius * settings.nodeSizeScale * vis.scale;

      if (isPrimary || isOneHop || isSearchHit) {
        focusedNodes.push({ n, vis, rgb, radius, isPrimary, isSearchHit, idx: i });
      } else {
        this._drawNode(ctx, n, vis, rgb, radius, false, false, theme, camera.scale, time, ambientMotion, i);
      }

      // 라벨 표시 우선순위 및 Text Fade Threshold 계산 (Obsidian 핵심 UX)
      const labelAlpha = this._computeLabelAlpha(
        n,
        vis.alpha,
        camera.scale,
        settings.textFadeThreshold,
        isPrimary,
        isOneHop,
        isSearchHit,
        hasFocus
      );
      if (labelAlpha > 0.04) {
        const priority =
          (isPrimary ? 1000 : 0) +
          (isSearchHit ? 800 : 0) +
          (isOneHop ? 500 : 0) +
          (n.nodeType === 'keyword' ? 100 : 10) +
          n.importance * 90;
        labelCandidates.push({
          n,
          radius,
          labelAlpha,
          isPrimary,
          isOneHop,
          isSearchHit,
          priority,
        });
      }
    }

    // 포커스된 노드를 최상위에 그려 이웃들이 절대 묻히지 않도록 보장
    for (let i = 0; i < focusedNodes.length; i += 1) {
      const item = focusedNodes[i];
      this._drawNode(
        ctx,
        item.n,
        item.vis,
        item.rgb,
        item.radius,
        item.isPrimary,
        item.isSearchHit,
        theme,
        camera.scale,
        time,
        ambientMotion,
        item.idx
      );
    }

    // 5. 엣지 가중치는 선택/호버 툴팁과 우측 패널로 분리 (캔버스 깔끔함 유지)
    ctx.restore();

    // 6. 스크린 공간 라벨 렌더링 (선명한 한글 서브픽셀 + AABB 충돌 제거)
    this._drawScreenLabels(ctx, width, height, labelCandidates, camera, theme);

    return needsMoreFrames;
  }

  _drawDotGrid(ctx, width, height, camera, theme) {
    const spacingWorld = 48;
    let spacingScreen = spacingWorld * camera.scale;
    while (spacingScreen < 22) spacingScreen *= 2;
    while (spacingScreen > 88) spacingScreen *= 0.5;

    const offsetX = ((width * 0.5 + camera.x) % spacingScreen + spacingScreen) % spacingScreen;
    const offsetY = ((height * 0.5 + camera.y) % spacingScreen + spacingScreen) % spacingScreen;

    ctx.fillStyle = theme.dotGrid;
    const dotSize = camera.scale > 1.4 ? 1.5 : 1.2;
    for (let x = offsetX; x < width; x += spacingScreen) {
      for (let y = offsetY; y < height; y += spacingScreen) {
        ctx.fillRect(x, y, dotSize, dotSize);
      }
    }
  }

  _drawEdge(ctx, link, vis, maxEdgeWeight, settings, theme, cameraScale, isEmphasized) {
    if (vis.alpha <= 0.01) return;
    const s = link.source;
    const t = link.target;

    const isDocLink = link.edgeType === 'mentions';
    const wNorm = (link.weight || 1) / Math.max(maxEdgeWeight, 1);
    const baseW = isDocLink ? 0.65 : 0.75 + wNorm * 2.2;
    const lineW = (baseW * settings.linkThickness * (isEmphasized ? 1.38 : 1.0)) / Math.pow(Math.max(cameraScale, 0.35), 0.35);

    const rgb = vis.highlight > 0.35 ? theme.accentRgb : theme.edgeRgb;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);

    if (settings.curvedLinks && !isDocLink) {
      const mx = (s.x + t.x) * 0.5;
      const my = (s.y + t.y) * 0.5;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.hypot(dx, dy) || 1;
      const curve = Math.min(24, dist * 0.1);
      ctx.quadraticCurveTo(mx - (dy / dist) * curve, my + (dx / dist) * curve, t.x, t.y);
    } else {
      ctx.lineTo(t.x, t.y);
    }

    if (isDocLink) {
      ctx.setLineDash([3 / Math.max(cameraScale, 0.5), 3 / Math.max(cameraScale, 0.5)]);
    }

    ctx.strokeStyle = rgba(rgb, vis.alpha);
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _drawEdgeWeightBadge(ctx, link, settings, theme, cameraScale) {
    const s = link.source;
    const t = link.target;
    let bx = (s.x + t.x) * 0.5;
    let by = (s.y + t.y) * 0.5;
    if (settings.curvedLinks) {
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.hypot(dx, dy) || 1;
      const curve = Math.min(24, dist * 0.1) * 0.5;
      bx -= (dy / dist) * curve;
      by += (dx / dist) * curve;
    }

    const invScale = 1 / Math.max(cameraScale, 0.45);
    const pillW = 20 * invScale;
    const pillH = 14 * invScale;
    const rad = 7 * invScale;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx - pillW * 0.5, by - pillH * 0.5, pillW, pillH, rad);
    ctx.fillStyle = theme.bgSurface;
    ctx.fill();
    ctx.lineWidth = 1 * invScale;
    ctx.strokeStyle = rgba(theme.accentRgb, 0.72);
    ctx.stroke();

    ctx.fillStyle = theme.accentHex;
    ctx.font = `700 ${9.5 * invScale}px ${theme.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(link.weight), bx, by + 0.4 * invScale);
    ctx.restore();
  }

  _drawEdgePulses(ctx, pulseEdges, settings, theme, cameraScale, time) {
    const invScale = 1 / Math.max(cameraScale, 0.45);
    const dotR = 2.1 * Math.min(invScale, 1.35);
    const haloR = 5.5 * Math.min(invScale, 1.35);

    ctx.save();
    for (let i = 0; i < pulseEdges.length; i += 1) {
      const { link, idx, strong } = pulseEdges[i];
      const s = link.source;
      const t = link.target;
      if (!s || !t) continue;

      const speed = strong ? 0.34 : 0.19;
      const phase = ((time * speed + (idx * 0.173) % 1) % 1 + 1) % 1;

      let px;
      let py;
      if (settings.curvedLinks && link.edgeType !== 'mentions') {
        const mx = (s.x + t.x) * 0.5;
        const my = (s.y + t.y) * 0.5;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dist = Math.hypot(dx, dy) || 1;
        const curve = Math.min(24, dist * 0.1);
        const cx = mx - (dy / dist) * curve;
        const cy = my + (dx / dist) * curve;
        const u = 1 - phase;
        px = u * u * s.x + 2 * u * phase * cx + phase * phase * t.x;
        py = u * u * s.y + 2 * u * phase * cy + phase * phase * t.y;
      } else {
        px = s.x + (t.x - s.x) * phase;
        py = s.y + (t.y - s.y) * phase;
      }

      const fade = Math.sin(phase * Math.PI);
      const alpha = (strong ? 0.92 : 0.55) * fade;
      if (alpha <= 0.04) continue;

      const grad = ctx.createRadialGradient(px, py, 0, px, py, haloR);
      grad.addColorStop(0, rgba(theme.accentRgb, alpha * 0.72));
      grad.addColorStop(1, rgba(theme.accentRgb, 0));
      ctx.beginPath();
      ctx.arc(px, py, haloR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, dotR, 0, Math.PI * 2);
      ctx.fillStyle = rgba(theme.accentRgb, alpha);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawNode(
    ctx,
    n,
    vis,
    rgb,
    radius,
    isPrimary,
    isSearchHit,
    theme,
    cameraScale,
    time = 0,
    ambientMotion = false,
    idx = 0
  ) {
    if (vis.alpha <= 0.01) return;
    const invS = 1 / Math.max(cameraScale, 0.45);
    const breathe = ambientMotion ? 0.85 + 0.15 * Math.sin(time * 1.9 + idx * 0.7) : 1;

    ctx.save();
    // 1. 발광 오라 (Tactical Cyan/Semantic Glow)
    if (vis.glow > 0.05) {
      const glowRgb = isSearchHit ? theme.searchMatchRgb : rgb;
      const outerR = radius + (isPrimary ? 11 : 7) * Math.min(invS, 1.35);
      const grad = ctx.createRadialGradient(n.x, n.y, radius * 0.35, n.x, n.y, outerR);
      grad.addColorStop(0, rgba(glowRgb, 0.4 * vis.glow * vis.alpha * breathe));
      grad.addColorStop(1, rgba(glowRgb, 0));
      ctx.beginPath();
      ctx.arc(n.x, n.y, outerR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // 1.5. 회전 타겟 락온 레티클 (선택/호버 주 노드 전용)
    if (isPrimary && vis.alpha > 0.5) {
      const reticleR = radius + 6.5 * Math.min(invS, 1.35);
      const angle = ambientMotion ? time * 0.65 : 0.35;
      ctx.save();
      ctx.translate(n.x, n.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.arc(0, 0, reticleR, 0, Math.PI * 2);
      ctx.setLineDash([5 * Math.min(invS, 1.3), 4 * Math.min(invS, 1.3)]);
      ctx.lineWidth = 1.25 * Math.min(invS, 1.35);
      ctx.strokeStyle = rgba(theme.accentRgb, 0.82);
      ctx.stroke();
      ctx.setLineDash([]);
      // 4방위 정밀 틱 마크
      const tickIn = reticleR + 1.5 * Math.min(invS, 1.3);
      const tickOut = reticleR + 4.8 * Math.min(invS, 1.3);
      ctx.beginPath();
      for (let k = 0; k < 4; k += 1) {
        const a = (k * Math.PI) / 2;
        ctx.moveTo(Math.cos(a) * tickIn, Math.sin(a) * tickIn);
        ctx.lineTo(Math.cos(a) * tickOut, Math.sin(a) * tickOut);
      }
      ctx.strokeStyle = rgba(theme.accentRgb, 0.9);
      ctx.lineWidth = 1.3 * Math.min(invS, 1.3);
      ctx.stroke();
      ctx.restore();
    }

    // 2. 노드 본체 (키워드: 원형 / 정책 문서: 다이아몬드)
    ctx.beginPath();
    if (n.nodeType === 'document') {
      const d = radius * 1.18;
      ctx.moveTo(n.x, n.y - d);
      ctx.lineTo(n.x + d, n.y);
      ctx.lineTo(n.x, n.y + d);
      ctx.lineTo(n.x - d, n.y);
      ctx.closePath();
    } else {
      ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
    }

    ctx.fillStyle = rgba(rgb, vis.alpha);
    ctx.fill();

    // 외곽 테두리
    ctx.lineWidth = (isPrimary ? 2.2 : n.pinned ? 2.0 : 1.25) * Math.min(invS, 1.4);
    ctx.strokeStyle = isSearchHit
      ? rgba(theme.searchMatchRgb, 0.95)
      : isPrimary
        ? theme.textPrimary
        : theme.nodeStroke;
    ctx.stroke();

    // 브리지 노드 또는 핀 고정 노드 표시 링
    if ((n.pinned || (n.is_bridge && cameraScale >= 0.85)) && vis.alpha > 0.5) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, radius + 3 * Math.min(invS, 1.3), 0, Math.PI * 2);
      ctx.lineWidth = 1 * Math.min(invS, 1.3);
      if (n.pinned) {
        ctx.strokeStyle = rgba(theme.accentRgb, 0.85);
      } else {
        ctx.setLineDash([2.5 * invS, 2.5 * invS]);
        ctx.strokeStyle = rgba(rgb, 0.5);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  _computeLabelAlpha(n, nodeAlpha, scale, threshold, isPrimary, isOneHop, isSearchHit, hasFocus) {
    if (isPrimary || isSearchHit) return 1.0;
    if (isOneHop) return Math.max(0.88, nodeAlpha);
    if (hasFocus) return 0; // 포커스 중 비연결 노드 라벨 숨김으로 완벽한 스포트라이트

    if (n.nodeType === 'document') {
      const docThresh = threshold * 1.45;
      const raw = (scale - docThresh) / 0.45;
      return Math.max(0, Math.min(0.9, raw)) * nodeAlpha;
    }

    // Obsidian Text Fade Threshold 공식: 줌 배율 × 노드 중요도 (기본 뷰에서도 주요 허브 12~18개 선명 노출)
    const effective = scale * (0.68 + n.importance * 1.55);
    const fadeStart = threshold * 0.56;
    const fadeFull = threshold * 1.02;
    const t = (effective - fadeStart) / Math.max(fadeFull - fadeStart, 0.15);
    return Math.max(0, Math.min(1, t)) * nodeAlpha;
  }

  _drawScreenLabels(ctx, width, height, candidates, camera, theme) {
    if (candidates.length === 0) return;

    candidates.sort((a, b) => b.priority - a.priority);
    const placedBoxes = [];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let i = 0; i < candidates.length; i += 1) {
      const { n, radius, labelAlpha, isPrimary, isOneHop, isSearchHit } = candidates[i];
      const sp = camera.worldToScreen(n.x, n.y, width, height);

      // 뷰포트 밖 라벨 컬링
      if (sp.x < -120 || sp.x > width + 120 || sp.y < -40 || sp.y > height + 40) continue;

      const fontSize = isPrimary
        ? 12.5
        : isOneHop || isSearchHit
          ? 11.5
          : n.nodeType === 'document'
            ? 10
            : Math.round((10.2 + n.importance * 2.2) * 10) / 10;
      const fontWeight = isPrimary || isSearchHit ? 700 : isOneHop || n.importance > 0.62 ? 600 : 500;

      ctx.font = `${fontWeight} ${fontSize}px ${theme.fontFamily}`;
      const label = n.label || n.id;
      const textW = ctx.measureText(label).width;
      const textH = fontSize + 4;
      const screenR = radius * camera.scale;

      const lx = sp.x;
      const ly = sp.y + screenR + 5;

      const box = {
        x0: lx - textW * 0.5 - 5,
        y0: ly - 2,
        x1: lx + textW * 0.5 + 5,
        y1: ly + textH + 2,
      };

      // 포커스된 주 노드가 아니면 이미 배치된 우선순위 높은 라벨과 충돌 검사
      if (!isPrimary) {
        let collides = false;
        for (let j = 0; j < placedBoxes.length; j += 1) {
          const b = placedBoxes[j];
          if (!(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1)) {
            collides = true;
            break;
          }
        }
        if (collides) continue;
      }

      placedBoxes.push(box);

      ctx.globalAlpha = labelAlpha;

      // 포커스/검색 매치 노드는 깔끔한 필(pill) 백드롭, 일반 노드는 부드러운 텍스트 할로
      if (isPrimary || isSearchHit) {
        ctx.beginPath();
        ctx.roundRect(box.x0 - 2, box.y0 - 1, textW + 14, textH + 3, 6);
        ctx.fillStyle = theme.bgSurface;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = isSearchHit
          ? rgba(theme.searchMatchRgb, 0.85)
          : rgba(theme.accentRgb, 0.65);
        ctx.stroke();
      } else {
        ctx.lineWidth = 3.5;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = theme.labelHalo;
        ctx.strokeText(label, lx, ly);
      }

      ctx.fillStyle = isPrimary
        ? theme.textPrimary
        : n.nodeType === 'document'
          ? theme.textSecondary
          : theme.textPrimary;
      ctx.fillText(label, lx, ly);
    }

    ctx.restore();
  }
}
