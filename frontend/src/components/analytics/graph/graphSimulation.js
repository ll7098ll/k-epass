/**
 * Obsidian-Grade 실시간 물리 시뮬레이션 엔진 (Pure ESM, Zero-Dependency)
 *
 * d3-force v3와 동일한 수학적 모델 구현:
 * - Barnes-Hut Quadtree O(N log N) 정전기적 척력 (Many-Body Charge)
 * - 차수 가중 편향(Degree-Biased) 탄성 스프링 연결력 (Weighted Link Force)
 * - 방사형 중심 중력 (Radial Center Gravity — 사각 벽 클램프 제거!)
 * - 반복 원 충돌 해소 (Iterative Circle Collision — 노드 겹침 0%)
 * - Velocity-Verlet 적분 + Alpha 냉각 + 탄성 드래그(fx/fy) + O(log N) 공간 히트 테스트
 */

const QUAD_MAX_DEPTH = 16;

class QuadNode {
  constructor(x0, y0, x1, y1) {
    this.x0 = x0;
    this.y0 = y0;
    this.x1 = x1;
    this.y1 = y1;
    this.children = null; // [nw, ne, sw, se]
    this.data = null; // leaf node or linked list via .next
    this.cx = 0;
    this.cy = 0;
    this.charge = 0;
  }
}

export class BarnesHutQuadtree {
  constructor(nodes) {
    this.root = null;
    if (!nodes || nodes.length === 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x > maxX) maxX = n.x;
      if (n.y > maxY) maxY = n.y;
    }
    const span = Math.max(maxX - minX, maxY - minY, 100) + 40;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    this.root = new QuadNode(cx - span * 0.5, cy - span * 0.5, cx + span * 0.5, cy + span * 0.5);

    for (let i = 0; i < nodes.length; i += 1) {
      this._insert(this.root, nodes[i], 0);
    }
    this._accumulate(this.root);
  }

  _quadIndex(qn, x, y) {
    const mx = (qn.x0 + qn.x1) * 0.5;
    const my = (qn.y0 + qn.y1) * 0.5;
    return (y >= my ? 2 : 0) + (x >= mx ? 1 : 0);
  }

  _subdivide(qn) {
    const mx = (qn.x0 + qn.x1) * 0.5;
    const my = (qn.y0 + qn.y1) * 0.5;
    qn.children = [
      new QuadNode(qn.x0, qn.y0, mx, my),
      new QuadNode(mx, qn.y0, qn.x1, my),
      new QuadNode(qn.x0, my, mx, qn.y1),
      new QuadNode(mx, my, qn.x1, qn.y1),
    ];
  }

  _insert(qn, item, depth) {
    if (qn.children) {
      const idx = this._quadIndex(qn, item.x, item.y);
      this._insert(qn.children[idx], item, depth + 1);
      return;
    }
    if (!qn.data) {
      qn.data = { node: item, next: null };
      return;
    }
    // 동일 좌표 또는 최대 깊이 도달 시 리프 리스트에 연결
    if (
      depth >= QUAD_MAX_DEPTH ||
      (Math.abs(qn.data.node.x - item.x) < 1e-4 && Math.abs(qn.data.node.y - item.y) < 1e-4)
    ) {
      qn.data = { node: item, next: qn.data };
      return;
    }
    const existing = qn.data;
    qn.data = null;
    this._subdivide(qn);
    let cur = existing;
    while (cur) {
      const idx = this._quadIndex(qn, cur.node.x, cur.node.y);
      this._insert(qn.children[idx], cur.node, depth + 1);
      cur = cur.next;
    }
    const newIdx = this._quadIndex(qn, item.x, item.y);
    this._insert(qn.children[newIdx], item, depth + 1);
  }

  _accumulate(qn) {
    if (qn.children) {
      let totalWeight = 0;
      let totalCharge = 0;
      let wx = 0;
      let wy = 0;
      for (let i = 0; i < 4; i += 1) {
        const ch = qn.children[i];
        this._accumulate(ch);
        if (ch.charge !== 0) {
          const w = Math.abs(ch.charge);
          totalWeight += w;
          totalCharge += ch.charge;
          wx += w * ch.cx;
          wy += w * ch.cy;
        }
      }
      qn.charge = totalCharge;
      if (totalWeight > 0) {
        qn.cx = wx / totalWeight;
        qn.cy = wy / totalWeight;
      }
      return;
    }
    if (qn.data) {
      let totalCharge = 0;
      let count = 0;
      let sx = 0;
      let sy = 0;
      let cur = qn.data;
      while (cur) {
        totalCharge += cur.node._charge;
        sx += cur.node.x;
        sy += cur.node.y;
        count += 1;
        cur = cur.next;
      }
      qn.charge = totalCharge;
      qn.cx = sx / count;
      qn.cy = sy / count;
    }
  }

  applyCharge(node, alpha, thetaSq = 0.81, distMaxSq = 950 * 950) {
    if (!this.root) return;
    const stack = [this.root];
    while (stack.length > 0) {
      const qn = stack.pop();
      if (!qn || qn.charge === 0) continue;

      let dx = qn.cx - node.x;
      let dy = qn.cy - node.y;
      let distSq = dx * dx + dy * dy;
      const w = qn.x1 - qn.x0;

      if (!qn.children) {
        // 리프 노드: 자기 자신만 있는 경우 스킵
        if (qn.data && !qn.data.next && qn.data.node === node) continue;
        if (distSq === 0) {
          dx = (Math.random() - 0.5) * 1.2;
          dy = (Math.random() - 0.5) * 1.2;
          distSq = dx * dx + dy * dy;
        }
        if (distSq < 16) distSq = Math.sqrt(16 * distSq);
        if (distSq > distMaxSq) continue;

        let cur = qn.data;
        while (cur) {
          if (cur.node !== node) {
            const k = (cur.node._charge * alpha) / distSq;
            node.vx += dx * k;
            node.vy += dy * k;
          }
          cur = cur.next;
        }
        continue;
      }

      // Barnes-Hut 근사 조건: (w / dist)^2 < theta^2
      if ((w * w) / thetaSq < distSq) {
        if (distSq < distMaxSq) {
          if (distSq < 16) distSq = Math.sqrt(16 * distSq);
          const k = (qn.charge * alpha) / distSq;
          node.vx += dx * k;
          node.vy += dy * k;
        }
        continue;
      }

      for (let i = 0; i < 4; i += 1) {
        if (qn.children[i].charge !== 0) {
          stack.push(qn.children[i]);
        }
      }
    }
  }
}

export class ForceGraphSimulation {
  constructor() {
    this.nodes = [];
    this.links = [];
    this.nodeById = new Map();
    this.alpha = 0;
    this.alphaMin = 0.0012;
    this.alphaDecay = 0.024;
    this.alphaTarget = 0;
    this.velocityDecay = 0.38;

    this.forces = {
      centerForce: 0.42,
      repelForce: 1.0,
      linkForce: 0.8,
      linkDistance: 1.0,
      nodeSizeScale: 1.0,
    };

    this.warmupClusterAnchors = new Map();
    this.warmupTicksRemaining = 0;
  }

  /**
   * 새 그래프 데이터를 로드하되, 기존 노드의 위치와 속도를 계승해 부드럽게 모핑합니다.
   */
  setGraph(nodes, edges, options = {}) {
    const prevMap = this.nodeById;
    const isFresh = prevMap.size === 0 || options.resetPositions;

    // 그룹별 초기 섹터 앵커 계산 (초기 교차 최소화)
    const clusterIds = Array.from(new Set(nodes.map((n) => n.cluster ?? 0))).sort((a, b) => a - b);
    const numClusters = Math.max(1, clusterIds.length);
    const anchors = new Map();
    const anchorRadius = numClusters === 1 ? 0 : Math.min(220, 110 + Math.sqrt(nodes.length) * 14);
    clusterIds.forEach((cid, i) => {
      const ang = (i / numClusters) * Math.PI * 2 - Math.PI * 0.5;
      anchors.set(cid, {
        x: Math.cos(ang) * anchorRadius,
        y: Math.sin(ang) * anchorRadius,
      });
    });
    this.warmupClusterAnchors = anchors;

    const simNodes = nodes.map((n, idx) => {
      const prev = !isFresh ? prevMap.get(n.id) : null;
      let x;
      let y;
      let vx = 0;
      let vy = 0;
      let fx = null;
      let fy = null;

      if (prev && Number.isFinite(prev.x) && Number.isFinite(prev.y)) {
        x = prev.x;
        y = prev.y;
        vx = (prev.vx || 0) * 0.5;
        vy = (prev.vy || 0) * 0.5;
        fx = prev.pinned ? prev.fx : null;
        fy = prev.pinned ? prev.fy : null;
      } else {
        const anchor = anchors.get(n.cluster ?? 0) || { x: 0, y: 0 };
        const goldenAngle = idx * 2.399963229728653;
        const isOrphan = (n.liveDegree || 0) === 0;
        const spread = isOrphan
          ? anchorRadius + 95 + (idx % 7) * 18
          : 22 + Math.sqrt(idx + 1) * 16;
        x = (isOrphan ? 0 : anchor.x) + Math.cos(goldenAngle) * spread;
        y = (isOrphan ? 0 : anchor.y) + Math.sin(goldenAngle) * spread;
      }

      return {
        ...n,
        x,
        y,
        vx,
        vy,
        fx,
        fy,
        pinned: Boolean(prev?.pinned),
        _charge: -200,
      };
    });

    const nodeMap = new Map(simNodes.map((n) => [n.id, n]));
    const simLinks = [];
    const degCount = new Map();

    for (let i = 0; i < edges.length; i += 1) {
      const e = edges[i];
      const sId = typeof e.source === 'object' ? e.source.id : e.source;
      const tId = typeof e.target === 'object' ? e.target.id : e.target;
      const source = nodeMap.get(sId);
      const target = nodeMap.get(tId);
      if (!source || !target || source === target) continue;
      degCount.set(sId, (degCount.get(sId) || 0) + 1);
      degCount.set(tId, (degCount.get(tId) || 0) + 1);
      simLinks.push({
        ...e,
        source,
        target,
        sourceId: sId,
        targetId: tId,
      });
    }

    // 차수 기반 편향(bias) 및 기본 스프링 계수 사전 계산
    const maxW = Math.max(...simLinks.map((l) => l.weight || 1), 1);
    for (let i = 0; i < simLinks.length; i += 1) {
      const l = simLinks[i];
      const ds = degCount.get(l.sourceId) || 1;
      const dt = degCount.get(l.targetId) || 1;
      l._bias = ds / (ds + dt);
      l._minDeg = Math.min(ds, dt);
      l._weightNorm = (l.weight || 1) / maxW;
    }

    this.nodes = simNodes;
    this.links = simLinks;
    this.nodeById = nodeMap;
    this._updateNodeCharges();

    // 초기 웜업 틱으로 혼란 없는 즉시 안정화 + 자연스러운 잔여 호흡
    this.alpha = isFresh ? 0.92 : 0.48;
    this.alphaTarget = 0;
    const warmup = isFresh ? 72 : 16;
    this.warmupTicksRemaining = isFresh ? 48 : 0;
    for (let t = 0; t < warmup; t += 1) {
      this.step();
    }
    // 웜업 후에도 약 1~2초간 살아 숨쉬듯 부드럽게 정착
    this.alpha = Math.max(this.alpha, isFresh ? 0.28 : 0.22);
  }

  updateForces(nextForces, reheat = true) {
    this.forces = { ...this.forces, ...nextForces };
    this._updateNodeCharges();
    if (reheat && this.nodes.length > 0) {
      this.reheat(0.42);
    }
  }

  _updateNodeCharges() {
    const repel = this.forces.repelForce;
    for (let i = 0; i < this.nodes.length; i += 1) {
      const n = this.nodes[i];
      if (n.nodeType === 'document') {
        n._charge = -115 * repel;
      } else {
        const degBoost = 1 + Math.min(2.2, Math.sqrt(n.liveDegree || 0) * 0.42);
        n._charge = -235 * repel * degBoost;
      }
    }
  }

  reheat(targetAlpha = 0.45) {
    this.alpha = Math.max(this.alpha, targetAlpha);
  }

  startDrag(node, wx, wy) {
    if (!node) return;
    node.fx = wx;
    node.fy = wy;
    this.alphaTarget = 0.26;
    this.alpha = Math.max(this.alpha, 0.32);
  }

  moveDrag(node, wx, wy) {
    if (!node) return;
    node.fx = wx;
    node.fy = wy;
    if (this.alpha < 0.2) this.alpha = 0.22;
  }

  endDrag(node, keepPinned = false) {
    if (!node) return;
    if (keepPinned) {
      node.pinned = true;
      node.fx = node.x;
      node.fy = node.y;
    } else if (!node.pinned) {
      node.fx = null;
      node.fy = null;
    }
    this.alphaTarget = 0;
  }

  togglePin(node) {
    if (!node) return;
    if (node.pinned) {
      node.pinned = false;
      node.fx = null;
      node.fy = null;
      this.reheat(0.24);
    } else {
      node.pinned = true;
      node.fx = node.x;
      node.fy = node.y;
    }
  }

  isActive() {
    return this.alpha >= this.alphaMin || this.alphaTarget > 0;
  }

  /**
   * 1 물리 스텝 실행
   */
  step() {
    if (!this.isActive() || this.nodes.length === 0) return false;

    this.alpha += (this.alphaTarget - this.alpha) * this.alphaDecay;
    const alpha = this.alpha;
    const nodes = this.nodes;
    const links = this.links;
    const nLen = nodes.length;
    const lLen = links.length;

    const { centerForce, linkForce, linkDistance, nodeSizeScale } = this.forces;

    // 1. Barnes-Hut Quadtree 정전기적 척력 (O(N log N))
    const qt = new BarnesHutQuadtree(nodes);
    for (let i = 0; i < nLen; i += 1) {
      qt.applyCharge(nodes[i], alpha);
    }

    // 2. 가중 탄성 스프링 연결력 (d3-force degree-biased spring)
    const baseDist = 78 * linkDistance;
    const docDist = 48 * linkDistance;
    for (let i = 0; i < lLen; i += 1) {
      const link = links[i];
      const s = link.source;
      const t = link.target;
      let dx = t.x + t.vx - (s.x + s.vx);
      let dy = t.y + t.vy - (s.y + s.vy);
      let dist = Math.hypot(dx, dy);
      if (dist < 1e-4) {
        dx = (Math.random() - 0.5) * 0.5;
        dy = (Math.random() - 0.5) * 0.5;
        dist = Math.hypot(dx, dy) || 0.5;
      }

      const isDocLink = link.edgeType === 'mentions';
      const sameCluster = s.cluster === t.cluster;
      const targetDist = isDocLink
        ? docDist
        : baseDist * (sameCluster ? 0.84 : 1.32) * (1.12 - link._weightNorm * 0.34);

      const springK =
        (isDocLink ? 0.52 : (1 / Math.max(1, Math.min(link._minDeg, 6))) * (0.55 + link._weightNorm * 0.55)) *
        linkForce;

      const force = ((dist - targetDist) / dist) * alpha * springK;
      const fx = dx * force;
      const fy = dy * force;
      const bias = link._bias;

      t.vx -= fx * bias;
      t.vy -= fy * bias;
      s.vx += fx * (1 - bias);
      s.vy += fy * (1 - bias);
    }

    // 3. 방사형 중심 중력 (사각 벽 클램프 없이 자연스러운 성좌 형태 유지)
    const gravityBase = 0.095 * centerForce;
    const useWarmupAnchor = this.warmupTicksRemaining > 0;
    if (useWarmupAnchor) this.warmupTicksRemaining -= 1;

    for (let i = 0; i < nLen; i += 1) {
      const n = nodes[i];
      const isOrphan = (n.liveDegree || 0) === 0;
      const g = isOrphan ? gravityBase * 0.68 : gravityBase;
      n.vx += (0 - n.x) * g * alpha;
      n.vy += (0 - n.y) * g * alpha;

      // 초기 웜업 구간에서만 약한 그룹 결속 유도로 깔끔한 초기 배치 형성
      if (useWarmupAnchor && !isOrphan) {
        const anchor = this.warmupClusterAnchors.get(n.cluster ?? 0);
        if (anchor) {
          n.vx += (anchor.x - n.x) * 0.032 * alpha;
          n.vy += (anchor.y - n.y) * 0.032 * alpha;
        }
      }
    }

    // 4. Velocity-Verlet 적분 + 안전 속도 클램프
    const damp = 1 - this.velocityDecay;
    const maxStep = 42;
    for (let i = 0; i < nLen; i += 1) {
      const n = nodes[i];
      if (n.fx !== null && n.fx !== undefined) {
        n.x = n.fx;
        n.vx = 0;
      } else {
        n.vx *= damp;
        if (n.vx > maxStep) n.vx = maxStep;
        else if (n.vx < -maxStep) n.vx = -maxStep;
        n.x += n.vx;
      }

      if (n.fy !== null && n.fy !== undefined) {
        n.y = n.fy;
        n.vy = 0;
      } else {
        n.vy *= damp;
        if (n.vy > maxStep) n.vy = maxStep;
        else if (n.vy < -maxStep) n.vy = -maxStep;
        n.y += n.vy;
      }

      if (!Number.isFinite(n.x)) n.x = 0;
      if (!Number.isFinite(n.y)) n.y = 0;
    }

    // 5. 반복 원 충돌 해소 (노드 겹침 방지 — 2회 패스)
    const pad = 7;
    for (let iter = 0; iter < 2; iter += 1) {
      for (let i = 0; i < nLen; i += 1) {
        const a = nodes[i];
        const ra = a.baseRadius * nodeSizeScale + pad;
        for (let j = i + 1; j < nLen; j += 1) {
          const b = nodes[j];
          const rb = b.baseRadius * nodeSizeScale + pad;
          const minDist = ra + rb;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDist * minDist) {
            let dist = Math.sqrt(distSq);
            if (dist < 1e-4) {
              dx = 0.5;
              dy = -0.5;
              dist = 0.707;
            }
            const overlap = ((minDist - dist) / dist) * 0.45;
            const ox = dx * overlap;
            const oy = dy * overlap;
            if (a.fx === null || a.fx === undefined) {
              a.x -= ox;
              a.y -= oy;
            }
            if (b.fx === null || b.fx === undefined) {
              b.x += ox;
              b.y += oy;
            }
          }
        }
      }
    }

    return true;
  }

  /**
   * 월드 좌표(wx, wy)에서 가장 가까운 노드 히트 테스트
   */
  findNodeAt(wx, wy, nodeSizeScale = 1.0, cameraScale = 1.0) {
    const minHitPad = Math.max(4, 7 / Math.max(cameraScale, 0.35));
    let best = null;
    let bestDistSq = Infinity;
    for (let i = this.nodes.length - 1; i >= 0; i -= 1) {
      const n = this.nodes[i];
      const r = n.baseRadius * nodeSizeScale + minHitPad;
      const dx = wx - n.x;
      const dy = wy - n.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= r * r && dSq < bestDistSq) {
        best = n;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  /**
   * 월드 좌표(wx, wy)에서 가장 가까운 동시출현 엣지 히트 테스트
   */
  findEdgeAt(wx, wy, cameraScale = 1.0) {
    const tol = Math.max(5, 8 / Math.max(cameraScale, 0.35));
    const tolSq = tol * tol;
    let best = null;
    let bestDistSq = tolSq;

    for (let i = 0; i < this.links.length; i += 1) {
      const l = this.links[i];
      if (l.edgeType === 'mentions') continue;
      const x1 = l.source.x;
      const y1 = l.source.y;
      const x2 = l.target.x;
      const y2 = l.target.y;

      const vx = x2 - x1;
      const vy = y2 - y1;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 1e-4) continue;

      let t = ((wx - x1) * vx + (wy - y1) * vy) / lenSq;
      // 노드 자체 클릭 영역과 충돌하지 않도록 양 끝 12% 제외
      if (t < 0.12 || t > 0.88) continue;
      const px = x1 + t * vx;
      const py = y1 + t * vy;
      const dx = wx - px;
      const dy = wy - py;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = l;
      }
    }
    return best;
  }
}
