// Extra indicators for the chart, picked from its indicator list. Each one is a few lines drawn
// either over the candles or in a pane of its own.
import { atrCalc, emaCalc, smaCalc } from './indicators';
import type { Candle } from './types';

export type Values = (number | null)[];
export interface Line { values: Values; color: string; style?: 'line' | 'dots' | 'bars' }
export interface Study { k: string; name: string; pane: boolean; guides?: number[]; params: number[]; calc: (cs: Candle[], p: number[]) => Line[] }

const BLUE = '#4da3ff', ORANGE = '#ff9f43', PURPLE = '#b388ff', GREEN = '#26a69a', RED = '#ef5350', YELLOW = '#e0b84a';

const each = (n: number, f: (i: number) => number | null): Values => Array.from({ length: n }, (_, i) => f(i));
/** `f` over the last `p` items ending at i; null until there are that many. */
const roll = (n: number, p: number, f: (from: number, to: number) => number | null) => each(n, i => (i < p - 1 ? null : f(i - p + 1, i)));
const highest = (cs: Candle[], a: number, b: number) => { let v = -Infinity; for (let i = a; i <= b; i++) v = Math.max(v, cs[i].h); return v; };
const lowest = (cs: Candle[], a: number, b: number) => { let v = Infinity; for (let i = a; i <= b; i++) v = Math.min(v, cs[i].l); return v; };
const mid = (cs: Candle[], p: number) => roll(cs.length, p, (a, b) => (highest(cs, a, b) + lowest(cs, a, b)) / 2);
const shift = (v: Values, by: number) => each(v.length, i => v[i - by] ?? null);
/** A moving average of a series that starts with gaps. */
const smooth = (v: Values, p: number, avg = smaCalc): Values => {
  const first = v.findIndex(x => x != null);
  if (first < 0) return v;
  return new Array(first).fill(null).concat(avg(v.slice(first).map(x => x ?? 0), p));
};
const wma = (a: number[], p: number) => roll(a.length, p, (from, to) => {
  let s = 0; for (let i = from; i <= to; i++) s += a[i] * (i - from + 1);
  return s / ((p * (p + 1)) / 2);
});
const typical = (c: Candle) => (c.h + c.l + c.c) / 3;

function sar(cs: Candle[], step = 0.02, max = 0.2): Values {
  const out: Values = new Array(cs.length).fill(null);
  if (cs.length < 2) return out;
  let up = cs[1].c >= cs[0].c, v = up ? cs[0].l : cs[0].h, ep = up ? cs[0].h : cs[0].l, af = step;
  for (let i = 1; i < cs.length; i++) {
    const c = cs[i], p = cs[i - 1], pp = cs[i - 2] ?? p;
    v += af * (ep - v);
    v = up ? Math.min(v, p.l, pp.l) : Math.max(v, p.h, pp.h);
    if (up ? c.l < v : c.h > v) { up = !up; v = ep; ep = up ? c.h : c.l; af = step; }
    else if (up ? c.h > ep : c.l < ep) { ep = up ? c.h : c.l; af = Math.min(max, af + step); }
    out[i] = v;
  }
  return out;
}

/** Wilder's running average, as ADX uses it. */
function rma(a: number[], p: number): Values {
  const out: Values = new Array(a.length).fill(null);
  if (a.length < p) return out;
  let v = 0; for (let i = 0; i < p; i++) v += a[i];
  v /= p; out[p - 1] = v;
  for (let i = p; i < a.length; i++) { v = (v * (p - 1) + a[i]) / p; out[i] = v; }
  return out;
}
function adx(cs: Candle[], p = 14): Line[] {
  const tr: number[] = [], up: number[] = [], dn: number[] = [];
  cs.forEach((c, i) => {
    const q = cs[i - 1] ?? c, a = c.h - q.h, b = q.l - c.l;
    tr.push(Math.max(c.h - c.l, Math.abs(c.h - q.c), Math.abs(c.l - q.c)));
    up.push(a > b && a > 0 ? a : 0); dn.push(b > a && b > 0 ? b : 0);
  });
  const t = rma(tr, p), pu = rma(up, p), pd = rma(dn, p);
  const di = (m: Values) => each(cs.length, i => (t[i] ? (100 * m[i]!) / t[i]! : null));
  const plus = di(pu), minus = di(pd);
  const dx = each(cs.length, i => { const a = plus[i], b = minus[i]; return a == null || b == null ? null : (100 * Math.abs(a - b)) / (a + b || 1); });
  return [{ values: smooth(dx, p, rma as typeof smaCalc), color: ORANGE }, { values: plus, color: GREEN }, { values: minus, color: RED }];
}

const closes = (cs: Candle[]) => cs.map(c => c.c);

export const STUDIES: Study[] = [
  { k: 'sma20', name: 'SMA', pane: false, params: [20], calc: (cs, [n]) => [{ values: smaCalc(closes(cs), n), color: BLUE }] },
  { k: 'ema9', name: 'EMA', pane: false, params: [9], calc: (cs, [n]) => [{ values: emaCalc(closes(cs), n), color: ORANGE }] },
  { k: 'ema200', name: 'EMA long', pane: false, params: [200], calc: (cs, [n]) => [{ values: emaCalc(closes(cs), n), color: RED }] },
  { k: 'wma20', name: 'WMA', pane: false, params: [20], calc: (cs, [n]) => [{ values: wma(closes(cs), n), color: PURPLE }] },
  { k: 'hma20', name: 'Hull average', pane: false, params: [20], calc: (cs, [n]) => {
    const a = closes(cs), half = wma(a, Math.max(1, Math.round(n / 2))), full = wma(a, n);
    const raw = each(a.length, i => (full[i] == null ? null : 2 * half[i]! - full[i]!));
    return [{ values: smooth(raw, Math.max(1, Math.round(Math.sqrt(n))), wma as typeof smaCalc), color: YELLOW }];
  } },
  { k: 'ichimoku', name: 'Ichimoku cloud', pane: false, params: [9, 26, 52], calc: (cs, [t, k, s]) => {
    const tenkan = mid(cs, t), kijun = mid(cs, k);
    const spanA = each(cs.length, i => (kijun[i] == null ? null : (tenkan[i]! + kijun[i]!) / 2));
    return [{ values: tenkan, color: BLUE }, { values: kijun, color: RED }, { values: shift(spanA, k), color: GREEN }, { values: shift(mid(cs, s), k), color: ORANGE }];
  } },
  { k: 'donchian', name: 'Donchian channels', pane: false, params: [20], calc: (cs, [n]) => [
    { values: roll(cs.length, n, (a, b) => highest(cs, a, b)), color: BLUE },
    { values: mid(cs, n), color: ORANGE },
    { values: roll(cs.length, n, (a, b) => lowest(cs, a, b)), color: BLUE },
  ] },
  { k: 'keltner', name: 'Keltner channels', pane: false, params: [20, 2], calc: (cs, [n, w]) => {
    const m = emaCalc(closes(cs), n), atr = atrCalc(cs, 10);
    const band = (s: number) => each(cs.length, i => (m[i] == null || atr[i] == null ? null : m[i]! + s * atr[i]!));
    return [{ values: band(w), color: PURPLE }, { values: m, color: PURPLE }, { values: band(-w), color: PURPLE }];
  } },
  { k: 'sar', name: 'Parabolic SAR', pane: false, params: [], calc: cs => [{ values: sar(cs), color: BLUE, style: 'dots' }] },

  { k: 'atr', name: 'ATR', pane: true, params: [14], calc: (cs, [n]) => [{ values: atrCalc(cs, n), color: RED }] },
  { k: 'adx', name: 'ADX / DMI', pane: true, guides: [25], params: [14], calc: (cs, [n]) => adx(cs, n) },
  { k: 'cci', name: 'CCI', pane: true, guides: [-100, 100], params: [20], calc: (cs, [n]) => {
    const tp = cs.map(typical), avg = smaCalc(tp, n);
    return [{ color: BLUE, values: roll(cs.length, n, (a, b) => {
      let d = 0; for (let i = a; i <= b; i++) d += Math.abs(tp[i] - avg[b]!);
      return d ? (tp[b] - avg[b]!) / (0.015 * (d / n)) : 0;
    }) }];
  } },
  { k: 'willr', name: 'Williams %R', pane: true, guides: [-80, -20], params: [14], calc: (cs, [n]) => [{ color: PURPLE, values: roll(cs.length, n, (a, b) => {
    const h = highest(cs, a, b), l = lowest(cs, a, b);
    return h > l ? (-100 * (h - cs[b].c)) / (h - l) : -50;
  }) }] },
  { k: 'mfi', name: 'Money flow (MFI)', pane: true, guides: [20, 80], params: [14], calc: (cs, [n]) => [{ color: GREEN, values: roll(cs.length, n + 1, (a, b) => {
    let up = 0, dn = 0;
    for (let i = a + 1; i <= b; i++) { const now = typical(cs[i]), was = typical(cs[i - 1]), flow = now * cs[i].v; if (now > was) up += flow; else if (now < was) dn += flow; }
    return dn ? 100 - 100 / (1 + up / dn) : 100;
  }) }] },
  { k: 'obv', name: 'On balance volume', pane: true, params: [], calc: cs => {
    let v = 0;
    return [{ color: BLUE, values: cs.map((c, i) => (v += i ? Math.sign(c.c - cs[i - 1].c) * c.v : 0)) }];
  } },
  { k: 'cmf', name: 'Chaikin money flow', pane: true, guides: [0], params: [20], calc: (cs, [n]) => [{ color: GREEN, values: roll(cs.length, n, (a, b) => {
    let flow = 0, vol = 0;
    for (let i = a; i <= b; i++) { const c = cs[i]; if (c.h > c.l) flow += ((c.c - c.l - (c.h - c.c)) / (c.h - c.l)) * c.v; vol += c.v; }
    return vol ? flow / vol : 0;
  }) }] },
  { k: 'roc', name: 'Rate of change', pane: true, guides: [0], params: [9], calc: (cs, [n]) => [{ color: BLUE, values: each(cs.length, i => (i < n ? null : (cs[i].c / cs[i - n].c - 1) * 100)) }] },
  { k: 'mom', name: 'Momentum', pane: true, guides: [0], params: [10], calc: (cs, [n]) => [{ color: ORANGE, values: each(cs.length, i => (i < n ? null : cs[i].c - cs[i - n].c)) }] },
  { k: 'ao', name: 'Awesome oscillator', pane: true, guides: [0], params: [5, 34], calc: (cs, [f, w]) => {
    const m = cs.map(c => (c.h + c.l) / 2), fast = smaCalc(m, f), slow = smaCalc(m, w);
    return [{ color: GREEN, style: 'bars', values: each(cs.length, i => (slow[i] == null ? null : fast[i]! - slow[i]!)) }];
  } },
];
export const studyOf = (k: string) => STUDIES.find(s => s.k === k);
/** The numbers in use: the saved ones when they fit this indicator, else its own. */
export const paramsOf = (s: Study, saved?: number[]) => (saved?.length === s.params.length && saved.every(v => v >= 1 && v <= 500) ? saved : s.params);
export const studyLabel = (s: Study, p: number[]) => (p.length ? `${s.name} ${p.join(', ')}` : s.name);
