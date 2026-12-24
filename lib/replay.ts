// Bar replay: step through past candles one at a time and practise trades on them.
// Everything here lives in memory only. It never touches the account, its balance or its drawings.
import { FEE, type FutSym, type Tf } from './config';
import { autoLevels, dirOf, liqPrice } from './engine';
import { MarketFeed } from './market';
import type { Candle, Closed, Position, Side } from './types';

export const WARMUP = 210;   // candles shown before the first step, enough for the 200 average

/** A chart feed that only knows the candles up to the one being replayed. */
export class ReplayFeed extends MarketFeed {
  private all: Candle[];
  index = 0;
  constructor(fs: FutSym, tf: Tf, all: Candle[], start: number) {
    super();
    this.fs = fs; this.tf = tf; this.mode = 'demo';   // not 'live': no inside-candle view of the past
    this.all = all.map(c => ({ ...c }));
    this.jump(start);
  }
  get total() { return this.all.length; }
  get done() { return this.index >= this.all.length - 1; }
  timeAt(i: number) { return this.all[i].t; }
  jump(i: number) {
    this.index = Math.max(1, Math.min(this.all.length - 1, Math.round(i)));
    this.candles = this.all.slice(0, this.index + 1);
    this.mkt.price = this.candles[this.index].c;
    this.announce();
  }
  /** Reveal the next candle, or null at the end. */
  step(): Candle | null {
    if (this.done) return null;
    const c = this.all[++this.index];
    this.candles.push(c); this.mkt.price = c.c;
    this.announce();
    return c;
  }
  private announce() { this.tickers.forEach(t => t()); this.bump(true); }
}

export interface Result extends Closed { r: number | null }

/** One practice trade at a time, plus the finished ones. */
export class ReplayBook {
  positions: Position[] = [];
  closed: Result[] = [];
  version = 0;
  private nextId = 1;
  private risk = 0;   // dollars at risk when the trade was opened
  private watchers = new Set<() => void>();
  private feed: ReplayFeed;
  toast: (msg: string, kind?: 'good' | 'bad') => void;
  constructor(feed: ReplayFeed, toast: (msg: string, kind?: 'good' | 'bad') => void = () => {}) { this.feed = feed; this.toast = toast; }

  subscribe = (fn: () => void) => { this.watchers.add(fn); return () => { this.watchers.delete(fn); }; };
  getVersion = () => this.version;
  private emit() { this.version++; this.watchers.forEach(w => w()); }
  note() { /* nothing is logged in replay */ }

  /** Enter at the close of the newest candle. */
  open(side: Side, margin: number, lev: number, slPct: number, rr: number) {
    if (this.positions.length) return this.toast('Close the open replay trade first');
    if (!(margin >= 1)) return this.toast('Margin must be at least $1', 'bad');
    const c = this.feed.candles[this.feed.index], price = c.c, liq = liqPrice(side, price, lev);
    const { sl, tp } = autoLevels(side, price, liq, slPct, rr), size = (margin * lev) / price;
    this.positions = [{ id: this.nextId++, sym: this.feed.fs.sym, side, lev, entry: price, size, margin, liq, tp, sl, fee: margin * lev * FEE, ts: c.t }];
    this.risk = Math.abs(price - sl) * size;
    this.emit();
  }
  setLevel(id: number, k: 'tp' | 'sl', v: number | null) {
    this.positions = this.positions.map(p => (p.id === id ? { ...p, [k]: v } : p));
    this.emit();
  }
  close(id: number, reason: string, exit = this.feed.mkt.price as number) {
    const p = this.positions.find(x => x.id === id); if (!p) return;
    const liquidated = reason === 'Liquidated';
    const gross = liquidated ? -p.margin : Math.max((exit - p.entry) * p.size * dirOf(p.side), -p.margin);
    const net = gross - (liquidated ? 0 : p.size * exit * FEE) - p.fee;
    this.closed = [{ id: p.id, sym: p.sym, side: p.side, lev: p.lev, size: p.size, entry: p.entry, exit, net, reason,
      ts: this.feed.candles[this.feed.index].t, openTs: p.ts, r: this.risk > 0 ? net / this.risk : null }, ...this.closed];
    this.positions = this.positions.filter(x => x.id !== id);
    this.toast(`${reason} · ${p.side.toUpperCase()} · ${net >= 0 ? '+' : '−'}$${Math.abs(net).toFixed(2)}`, net > 0 ? 'good' : 'bad');
    this.emit();
  }
  /** Check the open trade against a newly revealed candle. */
  onCandle(c: Candle) {
    for (const p of this.positions) {
      const d = dirOf(p.side), long = d > 0;
      const worst = long ? c.l : c.h, best = long ? c.h : c.l;
      // the stop (or liquidation) is checked first: the order of prices inside a candle is unknown
      const stop = p.sl ?? p.liq;
      if ((worst - stop) * d <= 0) {
        const fill = (c.o - stop) * d < 0 ? c.o : stop;   // a gap past the stop fills at the open
        if (p.sl == null || (fill - p.liq) * d <= 0) this.close(p.id, 'Liquidated', p.liq);
        else this.close(p.id, 'Stop loss', fill);
      } else if (p.tp != null && (best - p.tp) * d >= 0) this.close(p.id, 'Take profit', p.tp);
    }
  }
  /** Throw the open trade away without counting it (used when jumping to another time). */
  discard() { this.positions = []; this.emit(); }

  get stats() {
    const n = this.closed.length, wins = this.closed.filter(t => t.net > 0).length;
    return { n, wins, net: this.closed.reduce((s, t) => s + t.net, 0), r: this.closed.reduce((s, t) => s + (t.r ?? 0), 0) };
  }
}
