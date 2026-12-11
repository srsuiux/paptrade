'use client';
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { THEME_KEY } from './themeScript';

export type ThemePref = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

/** Colours the canvas needs (CSS variables cannot be read cheaply inside the draw loop). */
export const CANVAS = {
  dark: {
    bg: '#0b0e14', grid: '#1a212c', line: '#1d2430', guide: '#2a3342', muted: '#7d8aa0', text: '#dbe2ee', ink: '#ffffff',
    accent: '#f7931a', ema1: '#f7c948', ema2: '#4da3ff', bb: '#8e7cff', rsi: '#b388ff', ma: '#ffffff', vwap: '#ff6bd6',
    cross: 'rgba(219,226,238,.45)', float: 'rgba(16,20,27,.88)',
  },
  light: {
    bg: '#ffffff', grid: '#eceff3', line: '#dde1e8', guide: '#c3cad5', muted: '#5d687a', text: '#151b26', ink: '#151b26',
    accent: '#c26a00', ema1: '#a87b00', ema2: '#1668c7', bb: '#6a55d9', rsi: '#7c4dcc', ma: '#151b26', vwap: '#c2278f',
    cross: 'rgba(21,27,38,.4)', float: 'rgba(255,255,255,.92)',
  },
};
export type Palette = typeof CANVAS.dark;

const listeners = new Set<() => void>();
const media = () => window.matchMedia('(prefers-color-scheme: light)');

function readPref(): ThemePref {
  try { const p = localStorage.getItem(THEME_KEY); if (p === 'light' || p === 'dark') return p; } catch { /* ignore */ }
  return 'system';
}
const resolve = (p: ThemePref): Theme => (p === 'system' ? (media().matches ? 'light' : 'dark') : p);
function apply() { document.documentElement.setAttribute('data-theme', resolve(readPref())); }

export function setThemePref(p: ThemePref) {
  try { localStorage.setItem(THEME_KEY, p); } catch { /* ignore */ }
  apply(); listeners.forEach(l => l());
}
function subscribe(fn: () => void) {
  const m = media(), onSystem = () => { apply(); fn(); };
  listeners.add(fn); m.addEventListener('change', onSystem);
  return () => { listeners.delete(fn); m.removeEventListener('change', onSystem); };
}

export function useTheme() {
  const snap = useSyncExternalStore(subscribe, () => `${readPref()}:${resolve(readPref())}`, () => 'system:dark');
  useLayoutEffect(() => { apply(); }, [snap]);
  const [pref, theme] = snap.split(':') as [ThemePref, Theme];
  return { pref, theme };
}
