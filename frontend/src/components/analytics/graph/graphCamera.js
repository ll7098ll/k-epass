/**
 * Obsidian-Grade 2D 카메라 컨트롤러
 * - 마우스 커서 기준 휠 줌 (Cursor-Anchored Zoom)
 * - 부드러운 보간 (Smooth Damping & EaseOutCubic Fly-to)
 * - 바운딩 박스 자동 화면 맞춤 (Fit-to-Bounds)
 */

export const MIN_ZOOM = 0.18;
export const MAX_ZOOM = 5.5;

export class GraphCamera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.scale = 1;

    this.targetX = 0;
    this.targetY = 0;
    this.targetScale = 1;

    this.animating = false;
  }

  /**
   * 화면 CSS 픽셀 좌표(sx, sy) → 월드 좌표(wx, wy)
   */
  screenToWorld(sx, sy, width, height) {
    return {
      x: (sx - width * 0.5 - this.x) / this.scale,
      y: (sy - height * 0.5 - this.y) / this.scale,
    };
  }

  /**
   * 월드 좌표(wx, wy) → 화면 CSS 픽셀 좌표(sx, sy)
   */
  worldToScreen(wx, wy, width, height) {
    return {
      x: wx * this.scale + width * 0.5 + this.x,
      y: wy * this.scale + height * 0.5 + this.y,
    };
  }

  /**
   * 특정 화면 좌표(sx, sy)를 고정한 채 줌 배율 변경 (Obsidian/Figma 방식)
   */
  zoomAt(factor, sx, sy, width, height, instant = false) {
    const baseScale = instant ? this.scale : this.targetScale;
    const baseX = instant ? this.x : this.targetX;
    const baseY = instant ? this.y : this.targetY;

    const nextScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, baseScale * factor));
    const ratio = nextScale / baseScale;

    const cx = sx - width * 0.5;
    const cy = sy - height * 0.5;

    const nextX = cx - (cx - baseX) * ratio;
    const nextY = cy - (cy - baseY) * ratio;

    this.targetScale = nextScale;
    this.targetX = nextX;
    this.targetY = nextY;

    if (instant) {
      this.scale = nextScale;
      this.x = nextX;
      this.y = nextY;
      this.animating = false;
    } else {
      this.animating = true;
    }
  }

  panBy(dx, dy) {
    this.x += dx;
    this.y += dy;
    this.targetX = this.x;
    this.targetY = this.y;
    this.animating = false;
  }

  /**
   * 지정 노드로 카메라를 부드럽게 비행(Fly-to)
   */
  flyTo(wx, wy, desiredScale = null) {
    const nextScale = desiredScale
      ? Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, desiredScale))
      : Math.max(this.scale, 1.35);
    this.targetScale = nextScale;
    this.targetX = -wx * nextScale;
    this.targetY = -wy * nextScale;
    this.animating = true;
  }

  /**
   * 전체 노드 집합이 캔버스 여백 안에 아름답게 들어오도록 자동 맞춤
   */
  fitToNodes(nodes, width, height, padding = 58, instant = false) {
    if (!nodes || nodes.length === 0 || width <= 0 || height <= 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
      if (n.x < minX) minX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.x > maxX) maxX = n.x;
      if (n.y > maxY) maxY = n.y;
    }
    if (!Number.isFinite(minX)) return;

    const bw = Math.max(maxX - minX, 90);
    const bh = Math.max(maxY - minY, 90);
    const availW = Math.max(width - padding * 2, 120);
    const availH = Math.max(height - padding * 2, 120);

    const fitScale = Math.max(
      MIN_ZOOM,
      Math.min(1.65, Math.min(availW / bw, availH / bh))
    );
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;

    this.targetScale = fitScale;
    this.targetX = -midX * fitScale;
    this.targetY = -midY * fitScale;

    if (instant) {
      this.scale = this.targetScale;
      this.x = this.targetX;
      this.y = this.targetY;
      this.animating = false;
    } else {
      this.animating = true;
    }
  }

  /**
   * 매 프레임 카메라 보간 업데이트
   */
  update(dtSeconds) {
    if (!this.animating) return false;
    const k = 1 - Math.exp(-Math.min(dtSeconds, 0.05) * 14);
    this.x += (this.targetX - this.x) * k;
    this.y += (this.targetY - this.y) * k;
    this.scale += (this.targetScale - this.scale) * k;

    if (
      Math.abs(this.targetX - this.x) < 0.25 &&
      Math.abs(this.targetY - this.y) < 0.25 &&
      Math.abs(this.targetScale - this.scale) < 0.0015
    ) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.scale = this.targetScale;
      this.animating = false;
    }
    return true;
  }
}
