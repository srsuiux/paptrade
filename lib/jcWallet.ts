// The /jc practice wallet: its rules only, with no storage or network. Isolated margin, market orders,
// the same fee and liquidation maths as the rest of the app. It starts at $1,000 and nothing can add to it.
import { FEE, FUT_SYMS, futOf, type FutSym } from './config';
import { dirOf, liqPrice } from './engine';
import { fmt, usd } from './format';
import type { Candle, Closed, Position, Side } from './types';

export const JC_START = 1000;
export const JC_MAX_LEV = 50;
export const jcMarket = (sym: unknown): FutSym | undefined => FUT_SYMS.find(f => f.sym === sym && (f.cat === 'Crypto' || f.cat === 'Metals'));

/** `from`: candles starting at or after this time are checked against the stop, target and liquidation price. */
// `spot`: opened on a chart showing Coinbase spot, so it is priced from Coinbase until it is closed.
export type JcPosition = Position & { from: number; spot?: boolean };
export interface JcWallet { wallet: number; positions: JcPosition[]; history: Closed[]; nextId: number }
export const newWallet = (): JcWallet => ({ wallet: JC_START, positions: [], history: [], nextId: 1 });
export const free = (w: JcWallet) => Math.max(0, w.wallet - w.positions.reduce((s, p) => s + p.margin, 0));

export const priceKey = (sym: string, spot?: boolean) => (spot ? `${sym}:spot` : sym);

/** A refused order. Its message is shown to the trader. */
export class Refused extends Error {}
const no = (m: string): never => { throw new Refused(m); };
const nextMinute = (t: number) => Math.floor(t / 60000) * 60000 + 60000;

/** A stop or target must be on the right side of the price, and a stop must come before liquidation. */
function checkLevel(side: Side, k: 'tp' | 'sl', v: number, price: number, liq: number) {
  if (!(v > 0) || !Number.isFinite(v)) no('That price is not valid');
  const above = (v - price) * dirOf(side) > 0;
  if (k === 'tp' && !above) no(`For a ${side}, take profit must be ${side === 'long' ? 'above' : 'below'} the price`);
  if (k === 'sl' && (above || v === price || (v - liq) * dirOf(side) <= 0))
    no(`For a ${side}, stop loss must be ${side === 'long' ? 'below the price and above' : 'above the price and below'} the liquidation price`);
}

export interface Order { sym: string; side: Side; lev: number; margin: number; tp: number | null; sl: number | null; spot?: boolean }
export function open(w: JcWallet, o: Order, price: number, now: number): JcWallet {
  const { sym, side, lev, margin, tp, sl } = o;
  if (side !== 'long' && side !== 'short') no('Choose long or short');
  if (!Number.isInteger(lev) || lev < 1 || lev > JC_MAX_LEV) no(`Leverage is 1x to ${JC_MAX_LEV}x`);
  if (!(margin >= 1) || !Number.isFinite(margin)) no('Margin must be at least $1');
  const notional = margin * lev, fee = notional * FEE;
  if (margin + fee > free(w) + 1e-9) no(`Not enough balance. ${usd(free(w))} is free, and the fee is ${usd(fee)}`);
  const liq = liqPrice(side, price, lev);
  if (tp != null) checkLevel(side, 'tp', tp, price, liq);
  if (sl != null) checkLevel(side, 'sl', sl, price, liq);
  const p: JcPosition = { id: w.nextId, sym, side, lev, entry: price, size: notional / price, margin, liq, tp, sl, fee, ts: now, from: nextMinute(now), ...(o.spot ? { spot: true } : {}) };
  return { ...w, nextId: w.nextId + 1, wallet: w.wallet - fee, positions: [...w.positions, p] };
}

/** Close `pct` percent of a trade at `exit`. A liquidation loses the whole margin and charges no closing fee. */
export function close(w: JcWallet, id: number, exit: number, reason: string, now: number, pct = 100): JcWallet {
  const p = w.positions.find(x => x.id === id) ?? no('That trade is already closed');
  if (!(pct > 0 && pct <= 100)) no('Choose how much to close');
  const f = futOf(p.sym), k = pct / 100;
  const all = pct === 100 || Number((p.size * (1 - k)).toFixed(f.qtyDec)) <= 0 || Number((p.size * k).toFixed(f.qtyDec)) <= 0;
  const share = all ? 1 : k, size = p.size * share, margin = p.margin * share, openFee = p.fee * share;
  const liquidated = reason === 'Liquidated';
  const gross = liquidated ? -margin : Math.max((exit - p.entry) * size * dirOf(p.side), -margin);
  const closeFee = liquidated ? 0 : size * exit * FEE;
  const net = gross - closeFee - openFee;
  const rec: Closed = { id: all ? p.id : w.nextId, sym: p.sym, side: p.side, lev: p.lev, size, entry: p.entry, exit, net, reason: all ? reason : `${reason} ${pct}%`, ts: now, openTs: p.ts,
    ...(all ? (p.booked != null ? { total: net + p.booked } : {}) : { of: p.id }) };
  const rest: JcPosition = { ...p, size: p.size - size, margin: p.margin - margin, fee: p.fee - openFee, booked: (p.booked ?? 0) + net, ...(reason === 'Take profit' ? { tp: null, tpPct: undefined } : {}) };
  return {
    wallet: w.wallet + gross - closeFee, nextId: all ? w.nextId : w.nextId + 1,
    history: [rec, ...w.history].slice(0, 500),
    positions: all ? w.positions.filter(x => x.id !== id) : w.positions.map(x => (x.id === id ? rest : x)),
  };
}

/** Set or remove a stop or target. Only candles from the next minute on can trigger the new level. */
export function setLevel(w: JcWallet, id: number, k: 'tp' | 'sl', v: number | null, price: number, now: number): JcWallet {
  const p = w.positions.find(x => x.id === id) ?? no('That trade is already closed');
  if (k !== 'tp' && k !== 'sl') no('Unknown level');
  if (v != null) checkLevel(p.side, k, v, price, p.liq);
  return { ...w, positions: w.positions.map(x => (x.id === id ? { ...x, [k]: v, from: nextMinute(now), ...(k === 'tp' && v == null ? { tpPct: undefined } : {}) } : x)) };
}

export function setTpPct(w: JcWallet, id: number, pct: number): JcWallet {
  if (![25, 50, 75, 100].includes(pct)) no('Take profit can close 25, 50, 75 or 100%');
  return { ...w, positions: w.positions.map(x => (x.id === id ? { ...x, tpPct: pct } : x)) };
}

/** What a price range does to one trade. When a candle reaches both a loss and the target, the loss is taken
 *  first, because the order inside a candle is unknown. A price that jumps past a level fills where it opened. */
function hit(p: JcPosition, c: Pick<Candle, 'o' | 'h' | 'l'>): { price: number; reason: string } | null {
  const d = dirOf(p.side), worst = d > 0 ? c.l : c.h, best = d > 0 ? c.h : c.l;
  const past = (price: number, level: number) => (price - level) * d <= 0;   // at or beyond a losing level
  if (p.sl != null && past(worst, p.sl) && !past(c.o, p.liq)) return { price: past(c.o, p.sl) ? c.o : p.sl, reason: 'Stop loss' };
  if (past(worst, p.liq)) return { price: p.liq, reason: 'Liquidated' };
  if (p.tp != null && (best - p.tp) * d >= 0) return { price: (c.o - p.tp) * d >= 0 ? c.o : p.tp, reason: 'Take profit' };
  return null;
}

/** Run one market's trades through the minute candles since they were last checked, then the latest price. */
export function settle(w: JcWallet, sym: string, spot: boolean, candles: Candle[], price: number, now: number): JcWallet {
  for (const id of w.positions.filter(p => p.sym === sym && !!p.spot === spot).map(p => p.id)) {
    const run = (c: Pick<Candle, 'o' | 'h' | 'l'>, at: number) => {
      const p = w.positions.find(x => x.id === id); if (!p) return;
      const x = hit(p, c); if (!x) return;
      w = close(w, id, x.price, x.reason, at, x.reason === 'Take profit' ? p.tpPct ?? 100 : 100);
    };
    for (const c of candles) { const p = w.positions.find(x => x.id === id); if (!p) break; if (c.t >= p.from) run(c, Math.min(now, c.t + 60000)); }
    run({ o: price, h: price, l: price }, now);
    const last = candles[candles.length - 1];
    if (last) w = { ...w, positions: w.positions.map(x => (x.id === id ? { ...x, from: Math.max(x.from, last.t) } : x)) };
  }
  return w;
}
export const describe = (c: Closed) => `${c.reason} · ${c.sym} ${c.side.toUpperCase()} ${c.lev}x at ${fmt(c.exit, futOf(c.sym).dec)}`;
