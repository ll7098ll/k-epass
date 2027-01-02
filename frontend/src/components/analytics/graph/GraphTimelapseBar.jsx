import React from 'react';
import { Play, Pause, RotateCcw, X, Clock } from 'lucide-react';
import { Button } from '../../ui/Button';
import { AppSlider } from '../../ui/Controls';

export default function GraphTimelapseBar({
  dates = [],
  currentIndex = 0,
  isPlaying = false,
  speed = 1,
  visibleNodeCount = 0,
  visibleEdgeCount = 0,
  onTogglePlay,
  onSeek,
  onCycleSpeed,
  onRestart,
  onClose,
}) {
  if (!dates.length) return null;
  const maxIdx = Math.max(dates.length - 1, 0);
  const currentDate = dates[Math.min(currentIndex, maxIdx)] || '';

  return (
    <div
      role="region"
      aria-label="연결망 시간순 성장 타임랩스"
      className="absolute inset-x-3 bottom-[70px] md:bottom-3 z-20 flex items-center gap-3 rounded-[13px] border border-[var(--border-strong)] bg-[var(--bg-glass)] px-3 py-2 backdrop-blur-xl shadow-[var(--shadow-md)]"
    >
      <div className="inline-flex shrink-0 items-center gap-1">
        <Button
          variant="active"
          size="iconXs"
          onClick={onTogglePlay}
          title={isPlaying ? '일시정지' : '재생'}
          aria-label={isPlaying ? '일시정지' : '재생'}
        >
          {isPlaying ? <Pause size={13} /> : <Play size={13} />}
        </Button>

        <Button
          variant="ghost"
          size="iconXs"
          onClick={onRestart}
          title="처음부터 다시 재생"
          aria-label="처음부터 다시 재생"
        >
          <RotateCcw size={12} />
        </Button>

        <button
          type="button"
          onClick={onCycleSpeed}
          title="재생 속도 변경"
          className="h-7 rounded-[7px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 font-mono text-[10.5px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          {speed}×
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center justify-between text-[11px] tabular-nums">
          <span className="inline-flex items-center gap-1 font-mono font-bold text-[var(--accent)]">
            <Clock size={11} />
            <span>{currentDate}</span>
          </span>
          <span className="text-[10.5px] text-[var(--text-muted)]">
            노드 {visibleNodeCount} · 연결 {visibleEdgeCount}
          </span>
        </div>
        <AppSlider
          value={Math.min(currentIndex, maxIdx)}
          min={0}
          max={Math.max(maxIdx, 1)}
          step={1}
          onValueChange={onSeek}
          ariaLabel="타임랩스 날짜 위치"
        />
      </div>

      <Button
        variant="ghost"
        size="iconXs"
        onClick={onClose}
        title="타임랩스 종료 (전체 기간 복귀)"
        aria-label="타임랩스 종료"
      >
        <X size={13} />
      </Button>
    </div>
  );
}
