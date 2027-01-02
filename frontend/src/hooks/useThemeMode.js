import { useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';

const THEME_PREF_KEY = 'kepass_theme_pref'; // 'light' | 'dark' | 'system'
const LEGACY_THEME_KEY = 'eduradar_theme';

function getSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readInitialPref() {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem(THEME_PREF_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    const legacy = localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy === 'dark' || legacy === 'light') return legacy;
  } catch {}
  // 사용자 요청: DAYLIGHT LAB(라이트 테마)을 기본값으로 설정
  return 'light';
}

function applyThemeToDocument(pref, resolved) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', pref === 'system' ? 'light dark' : resolved);
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', resolved === 'dark' ? '#090e18' : '#eff4fa');
  }
}

/**
 * 듀얼 테마(DAYLIGHT LAB 라이트 기본 ↔ OBSIDIAN OPS 다크) 관리 훅.
 * - View Transitions API 기반 원형 아이리스 리빌 전환 지원
 * - 타 탭 storage 이벤트 실시간 동기화 및 reduced-motion 존중
 */
export function useThemeMode() {
  const [themePref, setThemePref] = useState(readInitialPref);
  const [systemTheme, setSystemTheme] = useState(getSystemTheme);

  const theme = themePref === 'system' ? systemTheme : themePref;

  useEffect(() => {
    applyThemeToDocument(themePref, theme);
    try {
      localStorage.setItem(THEME_PREF_KEY, themePref);
      localStorage.setItem(LEGACY_THEME_KEY, theme);
    } catch {}
  }, [themePref, theme]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setSystemTheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onStorage = (e) => {
      if (e.key === THEME_PREF_KEY && (e.newValue === 'light' || e.newValue === 'dark' || e.newValue === 'system')) {
        setThemePref(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setThemeWithIris = useCallback((nextPref, originEvent = null) => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
      typeof document === 'undefined' ||
      typeof document.startViewTransition !== 'function' ||
      prefersReduced
    ) {
      setThemePref(nextPref);
      return;
    }

    const x = originEvent?.clientX ?? window.innerWidth - 36;
    const y = originEvent?.clientY ?? 26;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    document.documentElement.classList.add('theme-iris-transition');
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        setThemePref(nextPref);
      });
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 420,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {});

    transition.finished.finally(() => {
      document.documentElement.classList.remove('theme-iris-transition');
    });
  }, []);

  const toggleTheme = useCallback(
    (originEvent = null) => {
      const next = theme === 'light' ? 'dark' : 'light';
      setThemeWithIris(next, originEvent);
    },
    [theme, setThemeWithIris]
  );

  return {
    theme,
    themePref,
    setThemePref: setThemeWithIris,
    toggleTheme,
  };
}
