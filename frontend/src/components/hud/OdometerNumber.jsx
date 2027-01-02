import React, { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';

/**
 * 계기판 스타일 롤링 숫자 카운터 (tabular-nums)
 * - prefers-reduced-motion 또는 calmMode 시 즉시 최종값 표시
 */
export default function OdometerNumber({
  value = 0,
  format = (n) => Math.round(n).toLocaleString(),
  duration = 420,
  className,
}) {
  const numeric = Number(value) || 0;
  const [display, setDisplay] = useState(numeric);
  const fromRef = useRef(numeric);

  useEffect(() => {
    const startVal = fromRef.current;
    if (startVal === numeric) return undefined;

    const prefersReduced =
      typeof window !== 'undefined' &&
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.getAttribute('data-calm') === 'true');

    if (prefersReduced || duration <= 0) {
      fromRef.current = numeric;
      const raf = requestAnimationFrame(() => setDisplay(numeric));
      return () => cancelAnimationFrame(raf);
    }

    let frameId = 0;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - (1 - p) ** 3;
      const current = startVal + (numeric - startVal) * eased;
      setDisplay(current);
      if (p < 1) {
        frameId = requestAnimationFrame(step);
      } else {
        fromRef.current = numeric;
        setDisplay(numeric);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frameId);
      fromRef.current = numeric;
    };
  }, [numeric, duration]);

  return <span className={cn('tabular-nums', className)}>{format(display)}</span>;
}
