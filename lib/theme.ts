'use client';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { LANDING_THEME_KEY, THEME_KEY } from './themeScript';

export type ThemePref = 'light' | 'black' | 'system';
export type Theme = 'light' | 'black';

/** Colours the canvas needs (CSS variables cannot be read cheaply inside the draw loop). */
export const CANVAS = {
  black: {   // matt black: neutral greys, no blue tint
    bg: '#0a0a0a', grid: '#161616', line: '#242424', guide: '#333333', muted: '#8a8a8a', text: '#e6e6e6', ink: '#ffffff',
    accent: '#f7931a', ema1: '#f7c948', ema2: '#4da3ff', bb: '#8e7cff', rsi: '#b388ff', ma: '#ffffff', vwap: '#ff6bd6',
    cross: 'rgba(230,230,230,.45)', float: 'rgba(18,18,18,.9)',
  },
  light: {
    bg: '#ffffff', grid: '#eceff3', line: '#dde1e8', guide: '#c3cad5', muted: '#5d687a', text: '#151b26', ink: '#151b26',
    accent: '#c26a00', ema1: '#a87b00', ema2: '#1668c7', bb: '#6a55d9', rsi: '#7c4dcc', ma: '#151b26', vwap: '#c2278f',
    cross: 'rgba(21,27,38,.4)', float: 'rgba(255,255,255,.92)',
  },
};
export type Palette = typeof CANVAS.black;

const listeners = new Set<() => void>();
const media = () => window.matchMedia('(prefers-color-scheme: light)');

/** On the landing page the choice is kept for the visit only, so it always opens dark. */
const store = (): [Storage, string] => (location.pathname === '/' ? [sessionStorage, LANDING_THEME_KEY] : [localStorage, THEME_KEY]);

function readPref(): ThemePref {
  try { const [st, key] = store(); const p = st.getItem(key); if (p === 'light' || p === 'black') return p;
    if (p === 'dark') return 'black';   // the old Dark theme is now Matt black
    if (p === 'system') return 'system';
  } catch { /* ignore */ }
  return 'black';   // dark is the default until the visitor chooses
}
const resolve = (p: ThemePref): Theme => (p === 'system' ? (media().matches ? 'light' : 'black') : p);
function apply() { document.documentElement.setAttribute('data-theme', resolve(readPref())); }

export function setThemePref(p: ThemePref) {
  try { const [st, key] = store(); st.setItem(key, p); } catch { /* ignore */ }
  apply(); listeners.forEach(l => l());
}
function subscribe(fn: () => void) {
  const m = media(), onSystem = () => { apply(); fn(); };
  listeners.add(fn); m.addEventListener('change', onSystem);
  return () => { listeners.delete(fn); m.removeEventListener('change', onSystem); };
}

export function useTheme() {
  const snap = useSyncExternalStore(subscribe, () => `${readPref()}:${resolve(readPref())}`, () => 'black:black');
  useLayoutEffect(() => { apply(); }, [snap]);
  const [pref, theme] = snap.split(':') as [ThemePref, Theme];
  return { pref, theme };
}
