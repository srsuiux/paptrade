// The long / short bot: every directional indicator read on each candle. The readings are the inputs of the
// same model and walk-forward test as lib/model.ts, so its percentages come with a result on unseen candles.
import { atrCalc, computeAll, DEFAULT_PARAMS } from './indicators';
import { train, type Model } from './model';
import { studyOf } from './studies';
import type { Candle } from './types';

export const AHEAD = 12;   // candles ahead that one indicator on its own is scored on

type Series = (number | null)[];
/** A reading above zero leans long, below zero leans short; within `flat` of zero it says neither. */
export interface Reader { name: string; says: string; flat: number; values: Series }

export function readers(cs: Candle[], sec: number): Reader[] {
  const I = computeAll(cs, sec, DEFAULT_PARAMS);
  const study = (k: string) => { const s = studyOf(k)!; return s.calc(cs, s.params).map(l => l.values); };
  const each = (f: (i: number) => number | null | undefined): Series => cs.map((_, i) => { const v = f(i); return v == null || !Number.isFinite(v) ? null : v; });
  const atr = (i: number) => I.atr[i] || null;
  /** How far the price is above a line, in ATRs. */
  const above = (line: Series) => each(i => (line[i] == null || !atr(i) ? null : (cs[i].c - line[i]!) / atr(i)!));
  /** How far one line is above another, in ATRs. */
  const gap = (a: Series, b: Series) => each(i => (a[i] == null || b[i] == null || !atr(i) ? null : (a[i]! - b[i]!) / atr(i)!));
  const around = (v: Series, mid: number, span: number) => each(i => (v[i] == null ? null : (v[i]! - mid) / span));
  const [ten, kij, spanA, spanB] = study('ichimoku'), [adx, plus, minus] = study('adx'), obv = study('obv')[0], sar = study('sar')[0];
  const roc = study('roc')[0], mom = study('mom')[0], ao = study('ao')[0];
  const r = (name: string, says: string, values: Series, flat = 0.1): Reader => ({ name, says, values, flat });
  return [
    r('EMA 20 / 50', 'fast average above slow', gap(I.e1, I.e2)),
    r('EMA 9 / 20', 'short trend', gap(study('ema9')[0], I.e1)),
    r('SMA 20', 'price above it', above(study('sma20')[0])),
    r('SMA 200', 'price above it', above(I.ma)),
    r('EMA 200', 'price above it', above(study('ema200')[0])),
    r('WMA 20', 'price above it', above(study('wma20')[0])),
    r('Hull average', 'price above it', above(study('hma20')[0])),
    r('VWAP', 'price above it', above(I.vwap)),
    r('Ichimoku cloud', 'price above the cloud', above(each(i => (spanA[i] == null || spanB[i] == null ? null : (spanA[i]! + spanB[i]!) / 2)))),
    r('Ichimoku lines', 'conversion above base', gap(ten, kij)),
    r('Supertrend', 'direction', each(i => (I.st.v[i] == null ? null : I.st.dir[i]))),
    r('Parabolic SAR', 'price above the dots', each(i => (sar[i] == null ? null : Math.sign(cs[i].c - sar[i]!)))),
    r('Bollinger', 'place in the band', each(i => { const m = I.bb.mid[i], u = I.bb.u[i]; return m == null || u == null || u === m ? null : (cs[i].c - m) / (u - m); })),
    r('Keltner', 'place in the channel', above(study('keltner')[1])),
    r('Donchian', 'place in the range', above(study('donchian')[1])),
    r('MACD', 'histogram', each(i => (I.macd.h[i] == null || !atr(i) ? null : I.macd.h[i]! / atr(i)!)), 0.02),
    r('RSI 14', 'above or below 50', around(I.rsi, 50, 25)),
    r('Stochastic', 'above or below 50', around(I.stoch.k, 50, 30)),
    r('CCI 20', 'above or below 0', around(study('cci')[0], 0, 100), 0.25),
    r('Williams %R', 'above or below −50', around(study('willr')[0], -50, 30)),
    r('Money flow', 'above or below 50', around(study('mfi')[0], 50, 25)),
    r('ADX / DMI', 'up moves against down moves', each(i => (plus[i] == null || minus[i] == null || adx[i] == null ? null : (plus[i]! - minus[i]!) / 20))),
    r('On balance volume', '20 candle flow', each(i => { if (i < 20) return null; let v = 0; for (let j = i - 19; j <= i; j++) v += cs[j].v; return v ? (obv[i]! - obv[i - 20]!) / v : 0; }), 0.05),
    r('Chaikin money flow', 'buying or selling', around(study('cmf')[0], 0, 0.2), 0.25),
    r('Rate of change', '9 candles', each(i => { const v = roc[i]; return v == null || !atr(i) ? null : (v * cs[i].c) / 100 / (atr(i)! * 3); })),
    r('Momentum', '10 candles', each(i => { const v = mom[i]; return v == null || !atr(i) ? null : v / (atr(i)! * 3); })),
    r('Awesome oscillator', 'above or below 0', each(i => { const v = ao[i]; return v == null || !atr(i) ? null : v / atr(i)!; })),
  ];
}

export const vote = (r: Reader, i: number): 1 | -1 | 0 => { const v = r.values[i]; return v == null || Math.abs(v) <= r.flat ? 0 : v > 0 ? 1 : -1; };

/** The model's inputs: every reading, on every candle that has all of them. */
export function botInputs(cs: Candle[], sec: number): { x: (number[] | null)[]; atr: (number | null)[] } {
  const all = readers(cs, sec);
  const x = cs.map((_, i) => {
    if (i < 200) return null;
    const row = all.map(r => r.values[i]);
    return row.some(v => v == null) ? null : (row as number[]).map(v => Math.max(-4, Math.min(4, v)));
  });
  return { x, atr: atrCalc(cs, 14) };
}

/** How often each indicator alone pointed the way the price had gone AHEAD candles later. */
export interface Record1 { hit: number; n: number }
export interface Study { model: Model; records: Record1[]; candles: number }

export function studyBot(cs: Candle[], sec: number): Study {
  const model = train(cs, c => botInputs(c, sec));
  const records = readers(cs, sec).map(r => {
    let hit = 0, n = 0;
    for (let i = 200; i + AHEAD < cs.length - 1; i++) {
      const v = vote(r, i), move = Math.sign(cs[i + AHEAD].c - cs[i].c);
      if (v && move) { n++; if (v === move) hit++; }
    }
    return { hit: n ? (hit / n) * 100 : 0, n };
  });
  return { model, records, candles: cs.length };
}
