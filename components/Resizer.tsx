'use client';
import { kvSet, kvRemove } from '@/lib/localdb';
import { useEffect, type KeyboardEvent, type PointerEvent } from 'react';

const MIN_CHART = 360;

/** Divider on the left edge of a right-hand panel: drag to resize, double-click for the default width. */
export default function Resizer({ target, cssVar, min, max, label }: { target: string; cssVar: string; min: number; max: number; label: string }) {
  const key = 'papertrader.width' + cssVar, lead = target === 'side' || target === 'notes';   // panels left of the chart grow when dragged right
  const apply = (w: number | null) => {
    const root = document.documentElement.style;
    if (w == null) root.removeProperty(cssVar); else root.setProperty(cssVar, w + 'px');
    try { if (w == null) kvRemove(key); else kvSet(key, String(w)); } catch { /* ignore */ }
  };
  useEffect(() => { try { const w = Number(localStorage.getItem(key)); if (w >= min && w <= max) document.documentElement.style.setProperty(cssVar, w + 'px'); } catch { /* ignore */ } }, [key, cssVar, min, max]);

  // the width now, and the widest it can go while the chart keeps a usable width
  const measure = () => {
    const w = document.getElementById(target)?.offsetWidth ?? min, chart = document.getElementById('chartBox')?.offsetWidth ?? MIN_CHART;
    return { w, top: Math.max(min, Math.min(max, w + chart - MIN_CHART)) };
  };
  const clamp = (w: number, top: number) => Math.round(Math.max(min, Math.min(top, w)));

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget, x0 = e.clientX, { w, top } = measure();
    el.setPointerCapture(e.pointerId); el.classList.add('drag');
    const move = (m: globalThis.PointerEvent) => apply(clamp(w + (lead ? m.clientX - x0 : x0 - m.clientX), top));
    const up = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', move); el.removeEventListener('lostpointercapture', up); };
    el.addEventListener('pointermove', move); el.addEventListener('lostpointercapture', up);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); e.nativeEvent.stopPropagation();   // the chart also listens for arrow keys
    const { w, top } = measure(); apply(clamp(w + ((e.key === 'ArrowLeft') === lead ? -20 : 20), top));
  };

  return <div className={'resizer' + (target === 'side' ? ' forside' : '') + (target === 'notes' ? ' fornotes' : '')} role="separator" aria-orientation="vertical" aria-label={label} title={label + ' · double-click to reset'} tabIndex={0}
    onPointerDown={down} onDoubleClick={() => apply(null)} onKeyDown={onKey} />;
}
