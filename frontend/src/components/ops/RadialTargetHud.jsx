import React from 'react';
import { List, Network, GitCompare, FileText, BellPlus, X, Crosshair } from 'lucide-react';
import { isGlobalRegion } from '../../data/geo/geoRegistry';
import { cn } from '../../lib/cn';

const ACTIONS = [
  { id: 'feed', label: '피드', icon: List, angle: -164 },
  { id: 'graph', label: '지식망', icon: Network, angle: -119 },
  { id: 'compare', label: '비교', icon: GitCompare, angle: -74 },
  { id: 'report', label: '보고서', icon: FileText, angle: -29 },
  { id: 'watch', label: '워치', icon: BellPlus, angle: 16 },
];

/**
 * 지도 타깃 락온 시 펼쳐지는 J.A.R.V.I.S. 래디얼 퀵 액션 HUD.
 * - 잠긴 지역/국가 좌표 주변에 5대 즉시 실행 액션을 원호 형태로 전개합니다.
 */
export default function RadialTargetHud({
  target,
  containerWidth,
  containerHeight,
  count = 0,
  highCount = 0,
  onAction,
  onRelease,
}) {
  if (!target || !Number.isFinite(target.screenX) || !Number.isFinite(target.screenY)) {
    return null;
  }

  // 스테이지 내부 안전 영역으로 클램핑
  const cx = Math.max(145, Math.min(containerWidth - 145, target.screenX));
  const cy = Math.max(132, Math.min(containerHeight - 152, target.screenY));
  const radius = 98;
  const globalTarget = isGlobalRegion(target.id);

  return (
    <div
      role="region"
      aria-label={`${target.label} 퀵 액션 메뉴`}
      className="pointer-events-none absolute inset-0 z-20"
    >
      {/* 원호 가이드 링 */}
      <svg
        width={containerWidth}
        height={containerHeight}
        className="pointer-events-none absolute inset-0 overflow-visible"
        aria-hidden="true"
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--hud-line-strong)"
          strokeWidth="1"
          strokeDasharray="3 5"
          opacity="0.7"
        />
      </svg>

      {/* 중앙 타깃 락 상태 캡슐 */}
      <div
        style={{ left: cx, top: cy + 34 }}
        className="hud-radial-item pointer-events-auto absolute flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--bg-hud-panel)] px-2.5 py-1 shadow-[var(--shadow-md)] backdrop-blur-xl"
      >
        <Crosshair size={11.5} className="text-[var(--accent)] shrink-0" />
        <span className="font-mono text-[10.5px] font-bold text-[var(--text-primary)] whitespace-nowrap">
          {target.shortLabel}
        </span>
        <span className="font-mono text-[10px] font-semibold text-[var(--accent)] tabular-nums">
          {count}건
        </span>
        {highCount > 0 && (
          <span className="rounded-full bg-[var(--status-alert-soft)] px-1.5 py-[1px] font-mono text-[9.5px] font-bold text-[var(--status-alert)] tabular-nums">
            H{highCount}
          </span>
        )}
        <button
          type="button"
          onClick={onRelease}
          aria-label="타깃 잠금 해제"
          className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X size={10} />
        </button>
      </div>

      {/* 5대 래디얼 액션 노드 */}
      {ACTIONS.map((act, idx) => {
        const Icon = act.icon;
        const rad = (act.angle * Math.PI) / 180;
        const x = cx + Math.cos(rad) * radius;
        const y = cy + Math.sin(rad) * radius;
        const label = act.id === 'compare' ? (globalTarget ? '해외비교' : '시도비교') : act.label;

        return (
          <button
            key={act.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAction(act.id, target);
            }}
            style={{
              left: x,
              top: y,
              animationDelay: `${idx * 28}ms`,
            }}
            className={cn(
              'hud-radial-item pointer-events-auto absolute flex items-center gap-1 rounded-full',
              'border border-[var(--accent-border)] bg-[var(--bg-hud-panel)] px-2.5 py-1.5',
              'text-[11px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-sm)] backdrop-blur-xl',
              'transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--text-inverse)]'
            )}
          >
            <Icon size={11.5} className="shrink-0" />
            <span className="whitespace-nowrap">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
