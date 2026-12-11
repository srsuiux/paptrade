import { FEE, MMR, START } from './config';
import type { Account, Position, Side } from './types';

export const dirOf = (side: Side) => (side === 'long' ? 1 : -1);
export const upnl = (p: Position, price: number) => (price - p.entry) * p.size * dirOf(p.side);
export const liqPrice = (side: Side, entry: number, lev: number) =>
  side === 'long' ? entry * (1 - 1 / lev + MMR) : entry * (1 + 1 / lev - MMR);

export const newAcct = (): Account => ({
  wallet: START, positions: [], history: [], nextId: 1, trades: 0, wins: 0,
  deposits: 0, invest: 0, holdings: {}, orders: [], transfers: [], log: [],
});

export const marginUsed = (a: Account) => a.positions.reduce((s, p) => s + p.margin, 0);
export const available = (a: Account) => Math.max(0, a.wallet - marginUsed(a));
export const totalUpnl = (a: Account, last: Record<string, number>) =>
  a.positions.reduce((s, p) => s + (last[p.sym] != null ? upnl(p, last[p.sym]) : 0), 0);
export const equity = (a: Account, last: Record<string, number>) => a.wallet + totalUpnl(a, last);
export const maxMargin = (a: Account, lev: number) => Math.max(0, Math.floor(available(a) / (1 + lev * FEE) * 100) / 100);

/** Stop / take-profit prices from a % stop distance and a reward:risk ratio (stop is kept clear of liquidation). */
export function autoLevels(side: Side, price: number, liq: number, slPct: number, rr: number) {
  const d = dirOf(side), want = (price * slPct) / 100, cap = Math.abs(price - liq) * 0.85, slD = Math.min(want, cap);
  return { sl: price - d * slD, tp: price + d * slD * rr, capped: want > cap };
}

/** Investment holdings valued at the given spot prices. */
export function holdingsValue(a: Account, spot: Record<string, number>) {
  return Object.entries(a.holdings).reduce((s, [sym, h]) => s + h.qty * (spot[sym] ?? h.cost / h.qty), 0);
}
