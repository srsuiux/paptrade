import type { Candle } from './types';

export function emaCalc(a: number[], p: number): (number | null)[] {
  const out: (number | null)[] = new Array(a.length).fill(null);
  if (a.length < p) return out;
  const k = 2 / (p + 1);
  let e = 0;
  for (let i = 0; i < p; i++) e += a[i];
  e /= p; out[p - 1] = e;
  for (let i = p; i < a.length; i++) { e = a[i] * k + e * (1 - k); out[i] = e; }
  return out;
}

export function smaCalc(a: number[], p: number): (number | null)[] {
  const out: (number | null)[] = new Array(a.length).fill(null);
  let s = 0;
  for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= p) s -= a[i - p]; if (i >= p - 1) out[i] = s / p; }
  return out;
}

export function vwapCalc(cs: Candle[], sec: number): number[] {
  const out: number[] = new Array(cs.length).fill(0);
  let pv = 0, vv = 0, key: number | null = null;
  for (let i = 0; i < cs.length; i++) {
    const d = new Date(cs[i].t);
    const k = sec >= 86400 ? d.getUTCFullYear() * 100 + d.getUTCMonth() : Math.floor(cs[i].t / 86400000);
    if (k !== key) { key = k; pv = 0; vv = 0; }
    const tp = (cs[i].h + cs[i].l + cs[i].c) / 3, v = cs[i].v || 0;
    pv += tp * v; vv += v; out[i] = vv ? pv / vv : tp;
  }
  return out;
}

export function bbCalc(a: number[], p = 20, m = 2) {
  const mid: (number | null)[] = new Array(a.length).fill(null), u = mid.slice(), l = mid.slice();
  for (let i = p - 1; i < a.length; i++) {
    let s = 0; for (let j = i - p + 1; j <= i; j++) s += a[j];
    const mean = s / p; let v = 0;
    for (let j = i - p + 1; j <= i; j++) v += (a[j] - mean) ** 2;
    const sd = Math.sqrt(v / p);
    mid[i] = mean; u[i] = mean + m * sd; l[i] = mean - m * sd;
  }
  return { mid, u, l };
}

export function rsiCalc(a: number[], p = 14): (number | null)[] {
  const out: (number | null)[] = new Array(a.length).fill(null);
  if (a.length <= p) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= p; i++) { const d = a[i] - a[i - 1]; if (d >= 0) g += d; else l -= d; }
  g /= p; l /= p; out[p] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = p + 1; i < a.length; i++) {
    const d = a[i] - a[i - 1];
    g = (g * (p - 1) + (d > 0 ? d : 0)) / p; l = (l * (p - 1) + (d < 0 ? -d : 0)) / p;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

export function macdCalc(a: number[], fast = 12, slow = 26, sig = 9) {
  const e12 = emaCalc(a, fast), e26 = emaCalc(a, slow), n = a.length;
  const m: (number | null)[] = new Array(n).fill(null), s = m.slice(), h = m.slice();
  for (let i = 0; i < n; i++) { const x = e12[i], y = e26[i]; if (x != null && y != null) m[i] = x - y; }
  const first = m.findIndex(v => v != null);
  if (first >= 0) emaCalc(m.slice(first) as number[], sig).forEach((v, j) => { if (v != null) { s[first + j] = v; h[first + j] = (m[first + j] as number) - v; } });
  return { m, s, h };
}

export function atrCalc(cs: Candle[], p = 14): (number | null)[] {
  const out: (number | null)[] = new Array(cs.length).fill(null);
  if (cs.length <= p) return out;
  const tr = (i: number) => Math.max(cs[i].h - cs[i].l, Math.abs(cs[i].h - cs[i - 1].c), Math.abs(cs[i].l - cs[i - 1].c));
  let a = 0; for (let i = 1; i <= p; i++) a += tr(i);
  a /= p; out[p] = a;
  for (let i = p + 1; i < cs.length; i++) { a = (a * (p - 1) + tr(i)) / p; out[i] = a; }
  return out;
}

/** Supertrend: ATR trailing stop that flips between support (dir 1) and resistance (dir -1). */
export function supertrendCalc(cs: Candle[], p = 10, mult = 3) {
  const atr = atrCalc(cs, p), v: (number | null)[] = new Array(cs.length).fill(null), dir: number[] = new Array(cs.length).fill(0);
  let up = 0, lo = 0, d = 1, started = false;
  for (let i = 0; i < cs.length; i++) {
    const a = atr[i]; if (a == null) continue;
    const mid = (cs[i].h + cs[i].l) / 2, bu = mid + mult * a, bl = mid - mult * a;
    if (!started) { up = bu; lo = bl; started = true; }
    else {
      up = bu < up || cs[i - 1].c > up ? bu : up;
      lo = bl > lo || cs[i - 1].c < lo ? bl : lo;
      if (d < 0 && cs[i].c > up) d = 1; else if (d > 0 && cs[i].c < lo) d = -1;
    }
    v[i] = d > 0 ? lo : up; dir[i] = d;
  }
  return { v, dir };
}

export function stochCalc(cs: Candle[], len = 14, smooth = 3, dLen = 3) {
  const raw = cs.map((c, i) => {
    if (i < len - 1) return null;
    let h = -Infinity, l = Infinity;
    for (let j = i - len + 1; j <= i; j++) { h = Math.max(h, cs[j].h); l = Math.min(l, cs[j].l); }
    return h === l ? 50 : ((c.c - l) / (h - l)) * 100;
  });
  const avg = (a: (number | null)[], n: number) => a.map((_, i) => {
    let s = 0; for (let j = i - n + 1; j <= i; j++) { const x = a[j]; if (j < 0 || x == null) return null; s += x; }
    return s / n;
  });
  const k = avg(raw, smooth);
  return { k, d: avg(k, dLen) };
}

/** Volume traded at each price level between lo and hi, for the candles from a to b. */
export function volumeProfile(cs: Candle[], a: number, b: number, lo: number, hi: number, rows = 40) {
  const bins = Array.from({ length: rows }, () => ({ up: 0, dn: 0 })), step = (hi - lo) / rows;
  for (let i = a; i <= b; i++) {
    const c = cs[i], from = Math.max(0, Math.floor((c.l - lo) / step)), to = Math.min(rows - 1, Math.floor((c.h - lo) / step));
    if (to < from) continue;
    const share = c.v / (to - from + 1);
    for (let r = from; r <= to; r++) bins[r][c.c >= c.o ? 'up' : 'dn'] += share;
  }
  const tot = bins.map(x => x.up + x.dn), sum = tot.reduce((s, x) => s + x, 0);
  let poc = 0; for (let r = 1; r < rows; r++) if (tot[r] > tot[poc]) poc = r;
  let bot = poc, top = poc, inside = tot[poc];                 // value area: 70% of volume around the POC
  while (inside < sum * 0.7 && (bot > 0 || top < rows - 1)) {
    if (top >= rows - 1 || (bot > 0 && tot[bot - 1] >= tot[top + 1])) inside += tot[--bot]; else inside += tot[++top];
  }
  return { bins, step, poc, bot, top, max: tot[poc] };
}

/** Support / resistance: swing highs and lows that cluster together, most-touched first. */
export function srLevels(cs: Candle[], a: number, b: number, tol: number, side = 5) {
  const pivots: number[] = [];
  for (let i = Math.max(a, side); i <= b - side; i++) {
    let isH = true, isL = true;
    for (let j = i - side; j <= i + side; j++) { if (cs[j].h > cs[i].h) isH = false; if (cs[j].l < cs[i].l) isL = false; }
    if (isH) pivots.push(cs[i].h);
    if (isL) pivots.push(cs[i].l);
  }
  const groups: { sum: number; n: number }[] = [];
  for (const v of pivots.sort((x, y) => x - y)) {
    const g = groups[groups.length - 1];
    if (g && v - g.sum / g.n <= tol) { g.sum += v; g.n++; } else groups.push({ sum: v, n: 1 });
  }
  const last = cs[b].c, all = groups.map(g => ({ price: g.sum / g.n, touches: g.n }));
  const best = (l: typeof all) => l.sort((x, y) => y.touches - x.touches || Math.abs(x.price - last) - Math.abs(y.price - last)).slice(0, 3);
  return [...best(all.filter(l => l.price > last)), ...best(all.filter(l => l.price <= last))];
}

export interface IndParams {
  ema1: number; ema2: number; ma: number; maType: 'sma' | 'ema'; bbLen: number; bbDev: number; rsiLen: number;
  macdF: number; macdS: number; macdSig: number;
}
export const DEFAULT_PARAMS: IndParams = { ema1: 20, ema2: 50, ma: 200, maType: 'sma', bbLen: 20, bbDev: 2, rsiLen: 14, macdF: 12, macdS: 26, macdSig: 9 };

export interface IndSet {
  e1: (number | null)[]; e2: (number | null)[]; ma: (number | null)[]; vwap: number[];
  bb: ReturnType<typeof bbCalc>; rsi: (number | null)[]; macd: ReturnType<typeof macdCalc>; atr: (number | null)[];
  st: ReturnType<typeof supertrendCalc>; stoch: ReturnType<typeof stochCalc>;
}
export function computeAll(candles: Candle[], sec: number, p: IndParams): IndSet {
  const cl = candles.map(c => c.c);
  return { e1: emaCalc(cl, p.ema1), e2: emaCalc(cl, p.ema2), ma: p.maType === 'ema' ? emaCalc(cl, p.ma) : smaCalc(cl, p.ma), vwap: vwapCalc(candles, sec),
           bb: bbCalc(cl, p.bbLen, p.bbDev), rsi: rsiCalc(cl, p.rsiLen), macd: macdCalc(cl, p.macdF, p.macdS, p.macdSig), atr: atrCalc(candles),
           st: supertrendCalc(candles), stoch: stochCalc(candles) };
}

/** Heikin-Ashi version of the candles (used only for drawing). */
export function heikinAshi(cs: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], close = (c.o + c.h + c.l + c.c) / 4;
    const open = i ? (out[i - 1].o + out[i - 1].c) / 2 : (c.o + c.c) / 2;
    out.push({ t: c.t, o: open, h: Math.max(c.h, open, close), l: Math.min(c.l, open, close), c: close, v: c.v });
  }
  return out;
}

export interface Reading { name: string; value: string; vote: 1 | 0 | -1 }
/** What each indicator says about the latest candle: bullish (1), neutral (0) or bearish (-1). */
export function technicals(cs: Candle[], I: IndSet, p: IndParams): Reading[] {
  const i = cs.length - 1; if (i < 1) return [];
  const c = cs[i].c, out: Reading[] = [];
  const add = (name: string, value: string, vote: number) => out.push({ name, value, vote: Math.sign(vote) as 1 | 0 | -1 });
  const e1 = I.e1[i], e2 = I.e2[i], ma = I.ma[i], rsi = I.rsi[i], k = I.stoch.k[i], h = I.macd.h[i];
  if (e1 != null && e2 != null) add(`EMA ${p.ema1} / ${p.ema2}`, e1 > e2 ? 'Fast above' : 'Fast below', e1 - e2);
  if (ma != null) add(`Price vs ${p.maType.toUpperCase()} ${p.ma}`, c > ma ? 'Above' : 'Below', c - ma);
  if (I.st.dir[i]) add('Supertrend', I.st.dir[i] > 0 ? 'Up' : 'Down', I.st.dir[i]);
  add('Price vs VWAP', c > I.vwap[i] ? 'Above' : 'Below', c - I.vwap[i]);
  if (h != null) add('MACD histogram', h > 0 ? 'Positive' : 'Negative', h);
  if (rsi != null) add(`RSI ${p.rsiLen}`, rsi.toFixed(1) + (rsi >= 70 ? ' · overbought' : rsi <= 30 ? ' · oversold' : ''), rsi >= 70 || rsi <= 30 || Math.abs(rsi - 50) < 5 ? 0 : rsi - 50);
  if (k != null) add('Stochastic %K', k.toFixed(1) + (k >= 80 ? ' · overbought' : k <= 20 ? ' · oversold' : ''), k >= 80 || k <= 20 || Math.abs(k - 50) < 5 ? 0 : k - 50);
  return out;
}
