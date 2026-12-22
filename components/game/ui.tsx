'use client';
// Pieces shared by the path screen and the lesson: formatting, icons, sounds, the countdown ring, confetti, the chart picker.
import { useEffect, useMemo, useState } from 'react';
import { CANDLE_SIZES, CHART_KINDS, candleSecs, clock, durShort, type CandlePref, type GSym, type Prefs } from '@/lib/game';
import { priceAt, type Feed, type Pt } from '@/lib/gameFeed';

// Three colours only: win (Duolingo green), loss (candle red), neutral (gold). Everything else is grey.

/* ---------- small helpers ---------- */

export const money = (p: number | null) => (p == null ? '—' : '$' + p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const pts = (n: number) => Math.round(n).toLocaleString('en-US');
export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + pts(Math.abs(n));
export const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
export const KIND_LABEL = { updown: 'Up / Down', strike: 'Strikes', range: 'Ranges' } as const;

export function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

/* ---------- one icon set, so every symbol has the same weight ---------- */

const PATHS: Record<string, { d: string; fill?: boolean }> = {
  flame: { d: 'M12 2.5c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.6 1.4-4.3 2.6-5.3.1 1.8.9 3 2.2 3.3C11 8.5 11 5.5 12 2.5z', fill: true },
  coin: { d: 'M12 12m-8.5 0a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M14.5 9.2c-.5-.7-1.4-1.1-2.5-1.1-1.5 0-2.6.8-2.6 1.9 0 2.6 5.3 1.4 5.3 4 0 1.1-1.2 1.9-2.7 1.9-1.2 0-2.2-.5-2.7-1.3M12 6.5v1.6M12 15.9v1.6' },
  bolt: { d: 'M13 2.5L5 13.5h6l-1 8 8-11h-6z', fill: true },
  heart: { d: 'M12 20.5s-8-4.7-8-10.4A4.4 4.4 0 0 1 12 7.5a4.4 4.4 0 0 1 8 2.6c0 5.7-8 10.4-8 10.4z', fill: true },
  star: { d: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z', fill: true },
  check: { d: 'M5 12.5l4.5 4.5L19 7.5' },
  x: { d: 'M6 6l12 12M18 6L6 18' },
  lock: { d: 'M7.5 11V8a4.5 4.5 0 0 1 9 0v3M5.5 11h13v10h-13z' },
  trophy: { d: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4v4h-4z' },
  target: { d: 'M12 12m-8.5 0a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M12 12m-4.5 0a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M12 12h.01' },
  back: { d: 'M15 5l-7 7 7 7' },
  chart: { d: 'M4 19.5h16M5 15l4.5-4.5 3.5 3.5L19 8M15 8h4v4' },
};
export function GIcon({ n, size = 18 }: { n: keyof typeof PATHS; size?: number }) {
  const p = PATHS[n];
  return (
    <svg className="gi" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
      fill={p.fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={p.fill ? 1.2 : 2} strokeLinecap="round" strokeLinejoin="round">
      <path d={p.d} />
    </svg>
  );
}

let actx: AudioContext | null = null, soundOn = true;
export function sfx(kind: 'win' | 'loss' | 'tap' | 'done') {
  if (!soundOn) return;
  try {
    if (!actx) actx = new (window.AudioContext ?? (window as any).webkitAudioContext)();
    const c = actx!, t = c.currentTime + 0.01;
    const tone = (f: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.12) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t + at);
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol, t + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      o.connect(g).connect(c.destination); o.start(t + at); o.stop(t + at + dur + 0.02);
    };
    if (kind === 'tap') tone(660, 0, 0.08, 'triangle', 0.06);
    if (kind === 'win') { tone(784, 0, 0.18); tone(1175, 0.11, 0.3); }
    if (kind === 'loss') { tone(220, 0, 0.25, 'sawtooth', 0.05); tone(175, 0.14, 0.3, 'sawtooth', 0.05); }
    if (kind === 'done') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.35));
  } catch { /* no audio */ }
}

export function setSound(on: boolean) { soundOn = on; }

/** Up or down over the last few seconds: steadier than tick by tick, so the colour does not flicker. */
export function trend(h: Pt[], p: number | null, ms = 3000) {
  if (p == null || !h.length) return '';
  const ref = priceAt(h, h[h.length - 1].t - ms) ?? h[0].p;
  return p > ref ? 'win' : p < ref ? 'loss' : '';
}


export const CANDLE_OPTS: { v: CandlePref; label: string }[] = [{ v: 'auto', label: 'Auto' }, ...CANDLE_SIZES.map(d => ({ v: d as CandlePref, label: durShort(d) }))];

/** Line, candles or Heikin Ashi, and the candle size. Used on the path screen and inside a lesson; both change the same setting. */
export function ChartPicker({ prefs, onChange, compact = false, secs }: { prefs: Prefs; onChange: (p: Partial<Prefs>) => void; compact?: boolean; secs?: number }) {
  const candles = prefs.chart !== 'line';
  return (
    <div className={'gm-chartpick' + (compact ? ' compact' : '')}>
      <div className="gm-seg" role="radiogroup" aria-label="Chart type">
        {CHART_KINDS.map(k => <button key={k.v} role="radio" aria-checked={prefs.chart === k.v} className={prefs.chart === k.v ? 'on' : ''} onClick={() => { sfx('tap'); onChange({ chart: k.v }); }}>{compact && k.v === 'ha' ? 'HA' : k.label}</button>)}
      </div>
      {candles && (
        <div className="gm-seg" role="radiogroup" aria-label="Candle size">
          {CANDLE_OPTS.map(o => (
            <button key={o.v} role="radio" aria-checked={prefs.candle === o.v} className={prefs.candle === o.v ? 'on' : ''} onClick={() => { sfx('tap'); onChange({ candle: o.v }); }}
              title={o.v === 'auto' && secs ? `Auto: ${durShort(candleSecs(prefs, secs))} candles for this call` : undefined}>
              {o.v === 'auto' && compact && secs ? `Auto · ${durShort(candleSecs({ ...prefs, candle: 'auto' }, secs))}` : o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Price({ sym, feed }: { sym: GSym; feed: Feed }) {
  const p = feed.price[sym];
  return <b className={'gm-price ' + trend(feed.hist[sym], p)}>{money(p)}</b>;
}

/** Live price chart on a time axis: the recent past on the left, then the time left until the finish line.
 *  With a line to beat, the price line and its fill are green on the winning side and red on the other.
 *  The vertical scale only changes when the price leaves it, so the picture stays steady. */
export function Ring({ left, total, small = false }: { left: number; total: number; small?: boolean }) {
  const r = 26, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, left / total));
  return (
    <div className={'gm-ring' + (small ? ' sm' : '') + (left < 5000 ? ' hot' : '')}>
      <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r={r} className="bg" /><circle cx="32" cy="32" r={r} className="fg" strokeDasharray={c} strokeDashoffset={c * (1 - f)} /></svg>
      <b>{clock(Math.ceil(left / 1000))}</b>
    </div>
  );
}

export function Confetti() {
  const bits = useMemo(() => Array.from({ length: 60 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.6, dur: 1.8 + Math.random() * 1.4, rot: Math.random() * 360,
    tone: ['win', 'neu', 'ink'][i % 3],
  })), []);
  return <div className="gm-confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} className={b.tone} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, transform: `rotate(${b.rot}deg)` }} />)}</div>;
}
