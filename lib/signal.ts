// Custom long / short signal. Plain rules on closed candles, so a signal never moves once printed.
//
//   score = 40·trend + 20·bias + 25·momentum + 15·strength          (each term is clipped to −1…+1)
//     trend    = (fast EMA − slow EMA) / ATR
//     bias     = (close − long MA) / (3·ATR)
//     momentum = MACD histogram / (0.25·ATR)
//     strength = (RSI − 50) / 20
//
//   LONG when the score crosses up through +ENTRY, SHORT when it crosses down through −ENTRY.
//   Stop = STOP_ATR·ATR from entry, target = RR times the stop distance.
import { FEE } from './config';
import type { IndSet } from './indicators';
import type { Candle, Side } from './types';

export const ENTRY = 50;
export const STOP_ATR = 1.5;
export const RR = 2;

export interface Term { name: string; math: string; points: number; max: number }
export interface Trade { i: number; side: Side; entry: number; sl: number; tp: number; end: number | null; r: number | null }
export interface Stats { trades: number; wins: number; winPct: number; avgR: number; totalR: number; feeR: number; needPct: number }
export interface SignalSet { score: (number | null)[]; trades: Trade[]; stats: Stats }

const clip = (v: number) => Math.max(-1, Math.min(1, v));

/** The four terms behind the score of candle i (null until every indicator has enough history). */
export function terms(cs: Candle[], I: IndSet, i: number): Term[] | null {
  const e1 = I.e1[i], e2 = I.e2[i], ma = I.ma[i], h = I.macd.h[i], rsi = I.rsi[i], atr = I.atr[i];
  if (e1 == null || e2 == null || ma == null || h == null || rsi == null || !atr) return null;
  const n = (v: number) => v.toFixed(2);
  const term = (name: string, raw: number, math: string, max: number): Term => ({ name, math: `${math} = ${n(raw)}`, points: clip(raw) * max, max });
  return [
    term('Trend', (e1 - e2) / atr, '(EMA fast − slow) / ATR', 40),
    term('Bias', (cs[i].c - ma) / (3 * atr), '(close − long MA) / 3·ATR', 20),
    term('Momentum', h / (0.25 * atr), 'MACD hist / 0.25·ATR', 25),
    term('Strength', (rsi - 50) / 20, '(RSI − 50) / 20', 15),
  ];
}

/**
 * Score every closed candle and replay the rules over them. The last candle is still forming, so it is
 * only used to open or close trades. One trade at a time, entered at the next candle's open.
 */
export function analyse(cs: Candle[], I: IndSet): SignalSet {
  const n = cs.length;
  const score: (number | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n - 1; i++) { const t = terms(cs, I, i); if (t) score[i] = t.reduce((s, x) => s + x.points, 0); }

  const trades: Trade[] = [];
  let open: Trade | null = null, feeSum = 0, closed = 0, wins = 0, total = 0;
  for (let i = 1; i < n; i++) {
    const now = score[i - 1], before = score[i - 2];
    if (!open && now != null && before != null) {
      const side: Side | null = now >= ENTRY && before < ENTRY ? 'long' : now <= -ENTRY && before > -ENTRY ? 'short' : null;
      if (side) {
        const d = side === 'long' ? 1 : -1, entry = cs[i].o, risk = STOP_ATR * I.atr[i - 1]!;
        open = { i, side, entry, sl: entry - d * risk, tp: entry + d * risk * RR, end: null, r: null };
        trades.push(open);
      }
    }
    if (!open) continue;
    const c = cs[i], long = open.side === 'long';
    // if one candle touches both, count the stop: the order inside a candle is unknown
    const stopped = long ? c.l <= open.sl : c.h >= open.sl, hit = long ? c.h >= open.tp : c.l <= open.tp;
    if (!stopped && !hit) continue;
    // a candle that opens past the stop fills at the open, not at the stop
    const exit = stopped ? (long ? Math.min(c.o, open.sl) : Math.max(c.o, open.sl)) : open.tp;
    const risk = Math.abs(open.entry - open.sl), fee = (FEE * (open.entry + exit)) / risk;
    open.end = i; open.r = ((exit - open.entry) * (long ? 1 : -1)) / risk - fee;
    feeSum += fee; total += open.r; closed++; if (open.r > 0) wins++;
    open = null;
  }
  const feeR = closed ? feeSum / closed : 0;
  return {
    score, trades,
    stats: {
      trades: closed, wins, winPct: closed ? (wins / closed) * 100 : 0, avgR: closed ? total / closed : 0, totalR: total, feeR,
      needPct: ((1 + feeR) / (1 + RR)) * 100,   // win rate where wins pay for losses and fees
    },
  };
}
