// Statistical long / short model, fitted to a long run of past candles.
//
//   For every past candle: what would a long (and a short) opened on the next candle have made, with a
//   stop of STOP_ATR·ATR, a target of RR times that, a time limit of HOLD candles, and fees?
//   A logistic regression learns  P(profit) = 1 / (1 + e^−(b0 + b1·x1 + … + bk·xk))  from the features x.
//   Expected value  EV = P·(average win) + (1 − P)·(average loss), in R. A call needs EV > MIN_EV.
//
// It is judged walk-forward: each block of history is traded by a model fitted only on what came before.
import { FEE } from './config';
import { atrCalc, emaCalc, macdCalc, rsiCalc, smaCalc } from './indicators';
import type { Candle, Side } from './types';

export const STOP_ATR = 1.5;
export const RR = 2;
export const HOLD = 48;
export const MIN_EV = 0.1;
const RIDGE = 10, FOLDS = 6, FIRST_TRAIN = 0.4, MIN_TRADES = 100, MIN_SAMPLES = 1500;

export const FEATURES = ['EMA 20 − 50 gap', 'Distance from SMA 200', 'MACD histogram', 'RSI 14', 'Last 5 candles', 'Last 20 candles', 'Place in 20-candle range', 'Volume vs average', 'Volatility vs average'];

const clip = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/** Scale-free inputs for every candle, using only that candle and earlier ones. */
export function features(cs: Candle[]): { x: (number[] | null)[]; atr: (number | null)[] } {
  const close = cs.map(c => c.c);
  const e20 = emaCalc(close, 20), e50 = emaCalc(close, 50), ma = smaCalc(close, 200), macd = macdCalc(close), rsi = rsiCalc(close, 14), atr = atrCalc(cs, 14);
  const x = cs.map((c, i) => {
    const a = atr[i], m = ma[i], h = macd.h[i], r = rsi[i], f = e20[i], s = e50[i];
    if (i < 200 || !a || m == null || h == null || r == null || f == null || s == null) return null;
    let hi = -Infinity, lo = Infinity, vol = 0, av = 0;
    for (let j = i - 19; j <= i; j++) { hi = Math.max(hi, cs[j].h); lo = Math.min(lo, cs[j].l); vol += cs[j].v / 20; }
    for (let j = i - 99; j <= i; j++) av += (atr[j] ?? a) / 100;
    return [
      (f - s) / a, (c.c - m) / a, h / a, (r - 50) / 50,
      (c.c - cs[i - 5].c) / (a * Math.sqrt(5)), (c.c - cs[i - 20].c) / (a * Math.sqrt(20)),
      hi > lo ? (c.c - lo) / (hi - lo) - 0.5 : 0,
      vol > 0 && c.v > 0 ? clip(Math.log(c.v / vol), 3) : 0,
      Math.log(a / av),
    ];
  });
  return { x, atr };
}

/** What a trade signalled at the close of candle i made, net of fees, in R. */
function outcome(cs: Candle[], atr: number, i: number, d: 1 | -1): { r: number; end: number } {
  const entry = cs[i + 1].o, risk = STOP_ATR * atr, sl = entry - d * risk, tp = entry + d * risk * RR;
  let end = i + HOLD, exit = cs[end].c;
  for (let j = i + 1; j <= i + HOLD; j++) {
    const c = cs[j];
    // both touched in one candle counts as the stop
    if (d > 0 ? c.l <= sl : c.h >= sl) { exit = d > 0 ? Math.min(c.o, sl) : Math.max(c.o, sl); end = j; break; }
    if (d > 0 ? c.h >= tp : c.l <= tp) { exit = tp; end = j; break; }
  }
  return { r: ((exit - entry) * d - FEE * (entry + exit)) / risk, end };
}

interface Sample { i: number; x: number[]; long: { r: number; end: number }; short: { r: number; end: number } }
export interface SideModel { w: number[]; win: number; loss: number }
export interface Fit { mean: number[]; sd: number[]; long: SideModel; short: SideModel }

function solve(A: number[][], b: number[]) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) { const k = A[r][c] / A[c][c]; for (let j = c; j < n; j++) A[r][j] -= k * A[c][j]; b[r] -= k * b[c]; }
  }
  const out = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let j = r + 1; j < n; j++) s -= A[r][j] * out[j]; out[r] = s / A[r][r]; }
  return out;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const scale = (fit: { mean: number[]; sd: number[] }, x: number[]) => [1, ...x.map((v, j) => clip((v - fit.mean[j]) / fit.sd[j], 4))];
const dot = (a: number[], b: number[]) => a.reduce((s, v, j) => s + v * b[j], 0);

/** Ridge logistic regression by Newton's method. */
function logistic(X: number[][], y: number[]) {
  const k = X[0].length, w = new Array(k).fill(0);
  for (let it = 0; it < 8; it++) {
    const g = new Array(k).fill(0), H = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let n = 0; n < X.length; n++) {
      const x = X[n], p = sigmoid(dot(w, x)), v = p * (1 - p);
      for (let a = 0; a < k; a++) { g[a] += (y[n] - p) * x[a]; for (let b = a; b < k; b++) H[a][b] += v * x[a] * x[b]; }
    }
    for (let a = 0; a < k; a++) { if (a) { g[a] -= RIDGE * w[a]; H[a][a] += RIDGE; } else H[a][a] += 1e-6; for (let b = 0; b < a; b++) H[a][b] = H[b][a]; }
    solve(H, g).forEach((s, a) => { w[a] += s; });
  }
  return w;
}

function fit(train: Sample[]): Fit {
  const k = train[0].x.length, n = train.length;
  const mean = Array.from({ length: k }, (_, j) => train.reduce((s, t) => s + t.x[j], 0) / n);
  const sd = mean.map((m, j) => Math.sqrt(train.reduce((s, t) => s + (t.x[j] - m) ** 2, 0) / n) || 1);
  const X = train.map(t => scale({ mean, sd }, t.x));
  const side = (key: 'long' | 'short'): SideModel => {
    const wins = train.filter(t => t[key].r > 0), losses = train.filter(t => t[key].r <= 0);
    const avg = (a: Sample[]) => (a.length ? a.reduce((s, t) => s + t[key].r, 0) / a.length : 0);
    return { w: logistic(X, train.map(t => (t[key].r > 0 ? 1 : 0))), win: avg(wins), loss: avg(losses) };
  };
  return { mean, sd, long: side('long'), short: side('short') };
}

export interface Odds { p: number; ev: number }
export interface Call { long: Odds; short: Odds; side: Side | null }

export function predict(f: Fit, x: number[]): Call {
  const z = scale(f, x);
  const odds = (m: SideModel): Odds => { const p = sigmoid(dot(m.w, z)); return { p, ev: p * m.win + (1 - p) * m.loss }; };
  const long = odds(f.long), short = odds(f.short), best: Side = long.ev >= short.ev ? 'long' : 'short';
  return { long, short, side: (best === 'long' ? long : short).ev > MIN_EV ? best : null };
}

export interface Result { trades: number; winPct: number; avgR: number; totalR: number; low: number; high: number }
export interface PastCall { t: number; side: Side; r: number }
export interface Model { fit: Fit; test: Result; calls: PastCall[]; proven: boolean; samples: number; from: number; to: number }

/** Mean result with its 95% confidence range. */
export function summarise(rs: number[]): Result {
  const n = rs.length, total = rs.reduce((s, r) => s + r, 0), avg = n ? total / n : 0;
  const se = n > 1 ? Math.sqrt(rs.reduce((s, r) => s + (r - avg) ** 2, 0) / (n - 1) / n) : Infinity;
  return { trades: n, winPct: n ? (rs.filter(r => r > 0).length / n) * 100 : 0, avgR: avg, totalR: total, low: avg - 1.96 * se, high: avg + 1.96 * se };
}

export function train(cs: Candle[], inputs: typeof features = features): Model {   // other inputs, same fit and same test
  const { x, atr } = inputs(cs), samples: Sample[] = [];
  for (let i = 0; i + HOLD < cs.length - 1; i++) {   // the last candle is still forming
    const v = x[i]; if (v) samples.push({ i, x: v, long: outcome(cs, atr[i]!, i, 1), short: outcome(cs, atr[i]!, i, -1) });
  }
  if (samples.length < MIN_SAMPLES) throw new Error(`not enough history: ${samples.length} usable candles, need ${MIN_SAMPLES}`);

  const calls: PastCall[] = [], start = Math.floor(samples.length * FIRST_TRAIN), size = Math.ceil((samples.length - start) / FOLDS);
  let busy = 0;
  for (let from = start; from < samples.length; from += size) {
    // leave a HOLD-candle gap, so no training label looks into the block being tested
    const f = fit(samples.filter(s => s.i + HOLD < samples[from].i));
    for (const s of samples.slice(from, from + size)) {
      if (s.i < busy) continue;   // one trade at a time
      const side = predict(f, s.x).side; if (!side) continue;
      calls.push({ t: cs[s.i + 1].t, side, r: s[side].r }); busy = s[side].end;
    }
  }
  const test = summarise(calls.map(c => c.r));
  return {
    fit: fit(samples), test, calls, proven: test.trades >= MIN_TRADES && test.low > 0,
    samples: samples.length, from: cs[0].t, to: cs[cs.length - 1].t,
  };
}
