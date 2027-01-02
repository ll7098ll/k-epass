import { useState, useEffect, useRef } from 'react';

/**
 * 상황실 KPI 카운터용 스프링 보간 오도미터 훅.
 * - motionPaused일 때는 즉시 목표값으로 스냅합니다.
 */
export function useAnimatedNumber(target, { duration = 420, disabled = false } = {}) {
  const safeTarget = Number.isFinite(Number(target)) ? Number(target) : 0;
  const [display, setDisplay] = useState(safeTarget);
  const currentRef = useRef(safeTarget);

  useEffect(() => {
    if (disabled || typeof requestAnimationFrame === 'undefined') {
      currentRef.current = safeTarget;
      const t = setTimeout(() => setDisplay(safeTarget), 0);
      return () => clearTimeout(t);
    }

    const from = currentRef.current;
    const delta = safeTarget - from;
    if (Math.abs(delta) < 0.01) {
      currentRef.current = safeTarget;
      return undefined;
    }

    let rafId = 0;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      // easeOutExpo
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const next = from + delta * eased;
      currentRef.current = next;
      setDisplay(Math.round(next));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        currentRef.current = safeTarget;
        setDisplay(safeTarget);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, duration, disabled]);

  return disabled ? safeTarget : display;
}
