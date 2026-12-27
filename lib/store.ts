import { kvSet } from '@/lib/localdb';
import { FEE, SPOT_FEE, START, futOf, spotOf } from './config';
import { available, dirOf, liqPrice, maxMargin, newAcct } from './engine';
import { fmt, sgn, usd } from './format';
import type { Account, LogCat, Mode, Position, Side } from './types';

type Toast = (msg: string, kind?: 'good' | 'bad') => void;
export interface OpenParams { sym: string; side: Side; price: number; lev: number; margin: number; tp: number | null; sl: number | null }

/** Holds the paper account. Immutable snapshots so React can subscribe with useSyncExternalStore.
 *  Every action that changes anything is also written to the trade log. */
export class AccountStore {
  private state: Account = newAcct();
  private listeners = new Set<() => void>();
  private mode: Mode | 'live' = 'live';
  private loaded = '';
  private seq = 0;
  last: Record<string, number> = {};
  toast: Toast = () => {};
  onClosed: (net: number) => void = () => {};

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.state;
  readonly serverSnapshot: Account = newAcct();
  getServerSnapshot = () => this.serverSnapshot;

  private key = () => 'papertrader.v2.' + (this.mode === 'demo' ? 'demo' : 'live');
  private set(next: Account) {
    this.state = next;
    try { kvSet(this.key(), JSON.stringify(next)); } catch { /* ignore */ }
    this.listeners.forEach(l => l());
  }
  /** Another window changed the saved account: take it, without writing it back. Returns the unsubscribe. */
  listenOtherWindows() {
    const on = (e: StorageEvent) => {
      if (e.key !== this.key() || !e.newValue) return;
      try { this.state = { ...newAcct(), ...JSON.parse(e.newValue) }; this.listeners.forEach(l => l()); } catch { /* ignore */ }
    };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }
  /** Returns the account with one more log line on top. */
  private L(a: Account, cat: LogCat, text: string, details?: string, sym?: string): Account {
    const ts = Date.now();
    return { ...a, log: [{ id: ts * 1000 + (this.seq++ % 1000), ts, cat, text, details, sym }, ...a.log].slice(0, 1000) };
  }
  /** Public: log something that is not a balance change (alerts, notes). */
  note(cat: LogCat, text: string, details?: string, sym?: string) { this.set(this.L(this.state, cat, text, details, sym)); }

  /** Simulated prices are on screen, with their own separate account. */
  get simulated() { return this.mode === 'demo'; }

  /** Load the account that belongs to the data mode (real prices vs simulated prices). */
  load(mode: Mode) {
    const m = mode === 'demo' ? 'demo' : 'live';
    if (this.loaded === m) return;           // same data mode: keep the account that is already in memory
    this.loaded = m; this.mode = m; this.last = {};   // real and simulated prices never mix
    let a = newAcct();
    try { const s = localStorage.getItem(this.key()); if (s) a = { ...newAcct(), ...JSON.parse(s) }; } catch { /* ignore */ }
    this.state = a; this.listeners.forEach(l => l());
  }

  /** Top up the futures wallet with paper money (amounts are offered in the UI). */
  addFunds(amount: number) {
    const a = this.state;
    if (!(amount > 0)) return false;
    this.set(this.L({ ...a, wallet: a.wallet + amount, deposits: (a.deposits ?? 0) + amount },
      'money', `Added ${usd(amount)} paper money`, `Futures wallet ${usd(a.wallet)} → ${usd(a.wallet + amount)} · Total added so far ${usd((a.deposits ?? 0) + amount)}`));
    this.toast(`Added ${usd(amount)} paper money`, 'good');
    return true;
  }

  /** Reset the balance to $0: closes open trades at no P&L, empties the investment wallet and holdings.
   *  History and the trade log are kept. `deposits` is set so "since start" still reads from zero. */
  resetBalance() {
    const a = this.state;
    this.set(this.L({ ...a, wallet: 0, invest: 0, positions: [], holdings: {}, deposits: -START },
      'money', 'Balance reset to $0', `Futures wallet ${usd(a.wallet)} → $0.00 · Investment ${usd(a.invest)} → $0.00 · ${a.positions.length} open position${a.positions.length === 1 ? '' : 's'} removed`));
    this.toast('Balance reset to $0', 'good');
  }

  /* ---------------- futures ---------------- */
  open(p: OpenParams): number | null {
    const a = this.state, { sym, side, price, lev, margin } = p, f = futOf(sym);
    if (!(margin >= 1)) { this.toast('Margin must be at least $1', 'bad'); return null; }
    const notional = margin * lev, fee = notional * FEE;
    if (margin + fee > available(a) + 1e-9) { this.toast(`Not enough balance. Max margin at ${lev}x is ${usd(maxMargin(a, lev))}`, 'bad'); return null; }
    const liq = liqPrice(side, price, lev), { tp, sl } = p;
    if (side === 'long') {
      if (tp && tp <= price) { this.toast('For a long, take profit must be above the entry price', 'bad'); return null; }
      if (sl && (sl >= price || sl <= liq)) { this.toast('For a long, stop loss must be below entry and above the liquidation price', 'bad'); return null; }
    } else {
      if (tp && tp >= price) { this.toast('For a short, take profit must be below the entry price', 'bad'); return null; }
      if (sl && (sl <= price || sl >= liq)) { this.toast('For a short, stop loss must be above entry and below the liquidation price', 'bad'); return null; }
    }
    const pos: Position = { id: a.nextId, sym, side, lev, entry: price, size: notional / price, margin, liq, tp, sl, fee, ts: Date.now() };
    const d = `Entry ${fmt(price, f.dec)} · Size ${pos.size.toFixed(f.qtyDec)} ${sym} (${usd(notional)}) · Margin ${usd(margin)} · Fee ${usd(fee, 3)} · TP ${tp ? fmt(tp, f.dec) : '—'} · SL ${sl ? fmt(sl, f.dec) : '—'} · Liq ${fmt(liq, f.dec)}`;
    this.set(this.L({ ...a, nextId: a.nextId + 1, wallet: a.wallet - fee, positions: [...a.positions, pos] }, 'trade', `Opened ${sym} ${side.toUpperCase()} ${lev}x  #${pos.id}`, d, sym));
    this.toast(`Opened ${sym} ${side.toUpperCase()} ${lev}x · ${pos.size.toFixed(f.qtyDec)} @ ${fmt(price, f.dec)}`, 'good');
    return pos.id;
  }

  /** Book the result of part of a trade now; the rest stays open with the same entry, stop and liquidation price. */
  closePart(id: number, pct: number, reason = 'Partial close', exit?: number) {
    const a = this.state, p = a.positions.find(x => x.id === id); if (!p || !(pct > 0)) return;
    const f = futOf(p.sym), k = pct / 100, size = p.size * k;
    if (k >= 1 || Number((p.size - size).toFixed(f.qtyDec)) <= 0 || Number(size.toFixed(f.qtyDec)) <= 0) return this.close(id, reason === 'Partial close' ? 'Manual' : reason, exit);   // too small to split
    const ex = exit ?? this.last[p.sym];
    if (ex == null) { this.toast(`Waiting for a ${p.sym} price. The trade is still open.`, 'bad'); return; }
    const margin = p.margin * k, openFee = p.fee * k, closeFee = size * ex * FEE;
    const gross = Math.max((ex - p.entry) * size * dirOf(p.side), -margin), net = gross - closeFee - openFee;
    const part = { id: a.nextId, of: p.id, sym: p.sym, side: p.side, lev: p.lev, size, entry: p.entry, exit: ex, net, reason: `${reason} ${pct}%`, ts: Date.now(), openTs: p.ts };
    const atTp = reason === 'Take profit';
    const rest: Position = { ...p, size: p.size - size, margin: p.margin - margin, fee: p.fee - openFee, booked: (p.booked ?? 0) + net, ...(atTp ? { tp: null, tpPct: undefined } : {}) };
    // the trade is counted, as a win or a loss, only when its last part closes
    this.set(this.L({
      ...a, nextId: a.nextId + 1, wallet: a.wallet + gross - closeFee,
      history: [part, ...a.history].slice(0, 200), positions: a.positions.map(x => (x.id === id ? rest : x)),
    }, 'trade', `${reason} ${pct}% · ${p.sym} ${p.side.toUpperCase()} ${p.lev}x #${p.id} · ${sgn(net)}`,
      `Entry ${fmt(p.entry, f.dec)} → Exit ${fmt(ex, f.dec)} · Closed ${size.toFixed(f.qtyDec)} of ${p.size.toFixed(f.qtyDec)} ${p.sym} · Fees ${usd(closeFee + openFee, 3)} · Net ${sgn(net)} · Margin still in ${usd(rest.margin)}${atTp ? ' · No take profit on the rest' : ''}`, p.sym));
    this.toast(`Booked ${pct}% of ${p.sym} ${p.side.toUpperCase()} · ${sgn(net)} · the rest is still open`, net > 0 ? 'good' : 'bad');
    this.onClosed(net);
  }

  /** How much of the trade the take profit closes when it is hit. */
  setTpPct(id: number, pct: number) {
    const a = this.state, p = a.positions.find(x => x.id === id); if (!p || (p.tpPct ?? 100) === pct) return;
    this.set(this.L({ ...a, positions: a.positions.map(x => (x.id === id ? { ...x, tpPct: pct } : x)) },
      'trade', `Take profit closes ${pct}% · ${p.sym} #${p.id}`, `Was ${p.tpPct ?? 100}%`, p.sym));
  }

  close(id: number, reason: string, exit?: number) {
    const a = this.state, i = a.positions.findIndex(p => p.id === id); if (i < 0) return;
    const p = a.positions[i], f = futOf(p.sym), ex = exit ?? this.last[p.sym];
    if (ex == null) { this.toast(`Waiting for a ${p.sym} price. The trade is still open.`, 'bad'); return; }
    let gross = (ex - p.entry) * p.size * dirOf(p.side), closeFee = p.size * ex * FEE;
    if (reason === 'Liquidated') { gross = -p.margin; closeFee = 0; }
    gross = Math.max(gross, -p.margin);
    const net = gross - closeFee - p.fee;
    const closed = { id: p.id, sym: p.sym, side: p.side, lev: p.lev, size: p.size, entry: p.entry, exit: ex, net, reason, ts: Date.now(), openTs: p.ts, ...(p.booked != null ? { total: net + p.booked } : {}) };
    const whole = net + (p.booked ?? 0);
    const label = reason === 'Manual' ? 'Closed (manual)' : reason;
    const d = `Entry ${fmt(p.entry, f.dec)} → Exit ${fmt(ex, f.dec)} · Gross ${sgn(gross)} · Fees ${usd(closeFee + p.fee, 3)} · Net ${sgn(net)} · Held ${Math.max(1, Math.round((Date.now() - p.ts) / 1000))}s${p.booked != null ? ` · Whole trade ${sgn(whole)}` : ''}`;
    this.set(this.L({
      ...a, wallet: a.wallet + gross - closeFee, trades: a.trades + 1, wins: a.wins + (whole > 0 ? 1 : 0),
      history: [closed, ...a.history].slice(0, 200), positions: a.positions.filter(x => x.id !== id),
    }, 'trade', `${label} · ${p.sym} ${p.side.toUpperCase()} ${p.lev}x #${p.id} · ${sgn(net)}`, d, p.sym));
    this.toast(`${reason === 'Manual' ? 'Closed' : reason} · ${p.sym} ${p.side.toUpperCase()} ${p.lev}x · ${sgn(net)}`, net > 0 ? 'good' : 'bad');
    this.onClosed(net);
  }
  closeAll() {
    const ps = this.state.positions.slice();
    if (ps.length) this.note('trade', `Close all pressed · ${ps.length} position${ps.length > 1 ? 's' : ''}`);
    ps.forEach(p => this.close(p.id, 'Manual'));
  }

  setLevel(id: number, k: 'tp' | 'sl', v: number | null) {
    const a = this.state, p = a.positions.find(x => x.id === id); if (!p) return;
    const f = futOf(p.sym), old = p[k];
    this.set(this.L({ ...a, positions: a.positions.map(x => (x.id === id ? { ...x, [k]: v, ...(k === 'tp' && v == null ? { tpPct: undefined } : {}) } : x)) },
      'trade', `${v == null ? 'Removed' : old ? 'Moved' : 'Set'} ${k === 'tp' ? 'take profit' : 'stop loss'} · ${p.sym} #${p.id}`, `${old ? fmt(old, f.dec) : '—'} → ${v == null ? '—' : fmt(v, f.dec)}`, p.sym));
  }

  /** Called on every price tick: fires liquidation, stop loss and take profit. */
  onPrice(sym: string, price: number) {
    this.last[sym] = price;
    for (const p of this.state.positions.filter(x => x.sym === sym)) {
      if (p.side === 'long') {
        if (price <= p.liq) this.close(p.id, 'Liquidated', p.liq);
        else if (p.sl && price <= p.sl) this.close(p.id, 'Stop loss', p.sl);
        else if (p.tp && price >= p.tp) this.closePart(p.id, p.tpPct ?? 100, 'Take profit', p.tp);
      } else {
        if (price >= p.liq) this.close(p.id, 'Liquidated', p.liq);
        else if (p.sl && price >= p.sl) this.close(p.id, 'Stop loss', p.sl);
        else if (p.tp && price <= p.tp) this.closePart(p.id, p.tpPct ?? 100, 'Take profit', p.tp);
      }
    }
  }

  /* ---------------- move money between wallets ---------------- */
  transfer(dir: 'toInvest' | 'toFutures', amount: number): boolean {
    const a = this.state;
    if (!(amount >= 0.01)) { this.toast('Enter an amount of at least $0.01', 'bad'); return false; }
    amount = Math.floor(amount * 100) / 100;
    const rec = { id: a.transfers.length + 1, dir, amount, ts: Date.now() };
    if (dir === 'toInvest') {
      if (amount > available(a) + 1e-9) { this.toast(`Only ${usd(available(a))} is free in the futures wallet (open trades hold margin)`, 'bad'); return false; }
      this.set(this.L({ ...a, wallet: a.wallet - amount, invest: a.invest + amount, transfers: [rec, ...a.transfers].slice(0, 100) },
        'money', `Moved ${usd(amount)} Futures → Investment`, `Futures wallet ${usd(a.wallet - amount)} · Investment ${usd(a.invest + amount)}`));
    } else {
      if (amount > a.invest + 1e-9) { this.toast(`Only ${usd(a.invest)} is available in the investment balance`, 'bad'); return false; }
      this.set(this.L({ ...a, wallet: a.wallet + amount, invest: a.invest - amount, transfers: [rec, ...a.transfers].slice(0, 100) },
        'money', `Moved ${usd(amount)} Investment → Futures`, `Futures wallet ${usd(a.wallet + amount)} · Investment ${usd(a.invest - amount)}`));
    }
    this.toast(`Moved ${usd(amount)} ${dir === 'toInvest' ? 'to Investment balance' : 'back to Futures wallet'}`, 'good');
    return true;
  }

  /* ---------------- spot investing (no leverage, no TP/SL) ---------------- */
  buy(sym: string, spend: number, price: number | undefined): boolean {
    const a = this.state, c = spotOf(sym);
    if (!price) { this.toast('Waiting for a price…', 'bad'); return false; }
    if (!(spend >= 1)) { this.toast('Minimum buy is $1', 'bad'); return false; }
    spend = Math.floor(spend * 100) / 100;
    if (spend > a.invest + 1e-9) { this.toast(`Not enough investment balance (${usd(a.invest)}). Move money in first.`, 'bad'); return false; }
    const fee = spend * SPOT_FEE, qty = (spend - fee) / price, h = a.holdings[sym] ?? { qty: 0, cost: 0 };
    this.set(this.L({
      ...a, invest: a.invest - spend,
      holdings: { ...a.holdings, [sym]: { qty: h.qty + qty, cost: h.cost + spend } },
      orders: [{ id: a.orders.length + 1, sym, side: 'buy' as const, qty, price, usd: spend, fee, ts: Date.now() }, ...a.orders].slice(0, 200),
    }, 'order', `Bought ${qty.toFixed(c.qtyDec)} ${sym} for ${usd(spend)}`, `Price ${fmt(price, c.dec)} · Fee ${usd(fee, 3)} · Investment balance after ${usd(a.invest - spend)}`, sym));
    this.toast(`Bought ${qty.toFixed(c.qtyDec)} ${sym} @ ${fmt(price, c.dec)}`, 'good');
    return true;
  }

  sell(sym: string, qty: number, price: number | undefined): boolean {
    const a = this.state, c = spotOf(sym), h = a.holdings[sym];
    if (!price) { this.toast('Waiting for a price…', 'bad'); return false; }
    if (!h || h.qty <= 0) { this.toast(`You don't hold any ${sym}`, 'bad'); return false; }
    if (!(qty > 0)) { this.toast('Enter a quantity to sell', 'bad'); return false; }
    qty = Math.min(qty, h.qty);
    const gross = qty * price, fee = gross * SPOT_FEE, costOut = h.cost * (qty / h.qty), pnl = gross - fee - costOut;
    const rest = h.qty - qty, holdings = { ...a.holdings };
    if (rest * price < 0.005) delete holdings[sym]; else holdings[sym] = { qty: rest, cost: h.cost - costOut };
    this.set(this.L({
      ...a, invest: a.invest + gross - fee, holdings,
      orders: [{ id: a.orders.length + 1, sym, side: 'sell' as const, qty, price, usd: gross, fee, pnl, ts: Date.now() }, ...a.orders].slice(0, 200),
    }, 'order', `Sold ${qty.toFixed(c.qtyDec)} ${sym} for ${usd(gross - fee)}`, `Price ${fmt(price, c.dec)} · Fee ${usd(fee, 3)} · P&L ${sgn(pnl)}`, sym));
    this.toast(`Sold ${qty.toFixed(c.qtyDec)} ${sym} @ ${fmt(price, c.dec)} · ${sgn(pnl)}`, pnl >= 0 ? 'good' : 'bad');
    return true;
  }
}
