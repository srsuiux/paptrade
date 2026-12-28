import { kvSet } from '@/lib/localdb';
import { FEE, START, futOf } from './config';
import { available, dirOf, liqPrice, maxMargin, newAcct } from './engine';
import { fmt, sgn, usd } from './format';
import type { Account, LogCat, Mode, Position, Prediction, Side } from './types';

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
    this.returnInvested();
  }

  /** The Investment wallet and coin buying were removed. Money a saved account still has there goes
   *  back to the futures wallet, coins at what was paid for them, so none of it is lost. */
  private returnInvested() {
    const a = this.state, back = a.invest + Object.values(a.holdings).reduce((s, h) => s + h.cost, 0);
    if (!(back > 0)) return;
    this.set(this.L({ ...a, wallet: a.wallet + back, invest: 0, holdings: {} },
      'money', `Returned ${usd(back)} to the futures wallet`, 'Investments were removed. Coins are returned at the price paid.'));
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

  /** Reset the balance to $0: closes open trades at no P&L.
   *  History and the trade log are kept. `deposits` is set so "since start" still reads from zero. */
  resetBalance() {
    const a = this.state;
    this.set(this.L({ ...a, wallet: 0, invest: 0, positions: [], holdings: {}, deposits: -START, predictions: (a.predictions ?? []).filter(p => p.result) },
      'money', 'Balance reset to $0', `Futures wallet ${usd(a.wallet)} → $0.00 · ${a.positions.length} open position${a.positions.length === 1 ? '' : 's'} removed`));
    this.toast('Balance reset to $0', 'good');
  }

  /* ---------------- predictions ---------------- */
  /** The stake leaves the wallet now; `settle` pays it back with the winnings. */
  predict(p: Omit<Prediction, 'id' | 'opened'>) {
    const a = this.state, f = futOf(p.sym);
    if (!(p.stake >= 1)) { this.toast('Stake at least $1', 'bad'); return false; }
    if (p.stake > available(a) + 1e-9) { this.toast(`Not enough practice balance. ${usd(available(a))} is free`, 'bad'); return false; }
    const made: Prediction = { ...p, id: a.nextId, opened: Date.now() };
    const what = `${p.sym} ${p.side.toUpperCase()} at or above ${fmt(p.target, f.dec)}${p.sim ? ' (simulated price)' : ''}`;
    this.set(this.L({ ...a, nextId: a.nextId + 1, wallet: a.wallet - p.stake, predictions: [made, ...(a.predictions ?? [])].slice(0, 200) },
      'trade', `Predicted ${what} · ${usd(p.stake)}`, `Price ${p.cents}¢ · pays ${usd((p.stake * 100) / p.cents)} if right · ends ${new Date(p.ends).toLocaleTimeString()}`, p.sym));
    this.toast(`Predicted ${what}`, 'good');
    return true;
  }
  /** `final` is the price at the end; null when none can be found, which returns the stake. */
  settle(id: number, final: number | null) {
    const a = this.state, p = a.predictions?.find(x => x.id === id); if (!p || p.result) return;
    const f = futOf(p.sym);
    const result: Prediction['result'] = final == null ? 'void' : (final >= p.target) === (p.side === 'yes') ? 'win' : 'loss';
    const back = result === 'win' ? (p.stake * 100) / p.cents : result === 'loss' ? 0 : p.stake, pnl = back - p.stake;
    this.set(this.L({ ...a, wallet: a.wallet + back, predictions: a.predictions!.map(x => (x.id === id ? { ...x, result, pnl, final: final ?? undefined } : x)) },
      'trade', `Prediction ${result === 'win' ? 'won' : result === 'loss' ? 'lost' : 'returned'} · ${p.sym} ${p.side.toUpperCase()} at or above ${fmt(p.target, f.dec)} · ${sgn(pnl)}`,
      final == null ? 'No price could be found for the end time.' : `Ended at ${fmt(final, f.dec)}`, p.sym));
    this.toast(`${p.sym} prediction ${result === 'win' ? 'won' : result === 'loss' ? 'lost' : 'returned'} · ${sgn(pnl)}`, result === 'loss' ? 'bad' : 'good');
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
}
