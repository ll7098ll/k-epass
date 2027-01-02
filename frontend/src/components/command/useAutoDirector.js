import { useEffect, useState } from 'react';

/**
 * 상황실 Auto-Director 훅
 * - 사용자가 유휴 상태일 때 일정 주기(기본 9초)로 급상승/주요 의제를 자동 순환 스포트라이트
 * - 수동 선택, 호버, calmMode, 탭 비활성화 시 즉시 정지
 */
export function useAutoDirector({
  items = [],
  enabled = true,
  paused = false,
  intervalMs = 9000,
}) {
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);

  const count = items.length;
  const active = Boolean(enabled && !paused && count > 1);

  useEffect(() => {
    if (!active) {
      const raf = requestAnimationFrame(() => setProgress(0));
      return () => cancelAnimationFrame(raf);
    }

    let elapsed = 0;
    const stepMs = 200;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      elapsed += stepMs;
      if (elapsed >= intervalMs) {
        elapsed = 0;
        setIndex((prev) => (prev + 1) % count);
        setProgress(0);
      } else {
        setProgress(elapsed / intervalMs);
      }
    }, stepMs);

    return () => window.clearInterval(id);
  }, [active, count, intervalMs]);

  const currentItem = count > 0 ? items[index % count] : null;

  return {
    active,
    index: count > 0 ? index % count : 0,
    progress,
    currentItem,
    jumpTo: (nextIdx) => {
      setIndex(nextIdx);
      setProgress(0);
    },
  };
}
