import { useState, useEffect, useCallback } from 'react';

const MOTION_STORAGE_KEY = 'kepass_hud_motion_paused';

/**
 * WCAG 2.2.2(Pause, Stop, Hide) & prefers-reduced-motion & Page Visibility 통합 모션 제어 훅.
 * - 상단 Command Bar의 LIVE/PAUSE 버튼으로 사용자가 상시 애니메이션을 즉시 정지/재개할 수 있습니다.
 * - 탭이 백그라운드로 이동하면 Canvas 60fps 루프를 자동 절전합니다.
 */
export function useMotionControl() {
  const [userPaused, setUserPaused] = useState(() => {
    try {
      return localStorage.getItem(MOTION_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [prefersReduced, setPrefersReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const [pageVisible, setPageVisible] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true
  );

  useEffect(() => {
    try {
      localStorage.setItem(MOTION_STORAGE_KEY, String(userPaused));
    } catch {}
  }, [userPaused]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setPrefersReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const toggleMotionPaused = useCallback(() => {
    setUserPaused((v) => !v);
  }, []);

  const motionPaused = userPaused || prefersReduced;
  const shouldAnimate = !motionPaused && pageVisible;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-motion', motionPaused ? 'paused' : 'live');
  }, [motionPaused]);

  return {
    motionPaused,
    userPaused,
    prefersReduced,
    pageVisible,
    shouldAnimate,
    toggleMotionPaused,
    setUserPaused,
  };
}
