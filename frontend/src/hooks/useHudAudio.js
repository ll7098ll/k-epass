import { useState, useRef, useCallback, useEffect } from 'react';

const SFX_KEY = 'kepass_hud_sfx_enabled';

/**
 * Zero-Asset Web Audio API J.A.R.V.I.S. 마이크로 효과음 합성기.
 * - 사무실·공공 환경 배려를 위해 기본값은 음소거(false)이며 사용자가 원할 때만 활성화합니다.
 */
export function useHudAudio() {
  const [sfxEnabled, setSfxEnabled] = useState(() => {
    try {
      return localStorage.getItem(SFX_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const ctxRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(SFX_KEY, String(sfxEnabled));
    } catch {}
  }, [sfxEnabled]);

  const getContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    if (ctxRef.current.state === 'suspended') {
      ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  }, []);

  const playCue = useCallback(
    (kind = 'tick') => {
      if (!sfxEnabled) return;
      const ctx = getContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);

        if (kind === 'lock') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(620, now);
          osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.045, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
          osc.start(now);
          osc.stop(now + 0.095);
        } else if (kind === 'switch') {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(480, now);
          osc.frequency.exponentialRampToValueAtTime(720, now + 0.04);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.035, now + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
          osc.start(now);
          osc.stop(now + 0.07);
        } else if (kind === 'ping') {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1140, now);
          osc.frequency.exponentialRampToValueAtTime(840, now + 0.08);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.03, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
          osc.start(now);
          osc.stop(now + 0.12);
        } else {
          // tick
          osc.type = 'sine';
          osc.frequency.setValueAtTime(860, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.025, now + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
          osc.start(now);
          osc.stop(now + 0.035);
        }
      } catch {}
    },
    [sfxEnabled, getContext]
  );

  const toggleSfx = useCallback(() => {
    setSfxEnabled((prev) => {
      const next = !prev;
      if (next) {
        // 활성화 시 가벼운 확인음
        const ctx = getContext();
        if (ctx) {
          try {
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(580, now);
            osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.04, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.09);
          } catch {}
        }
      }
      return next;
    });
  }, [getContext]);

  return { sfxEnabled, toggleSfx, playCue };
}
