import { kvSet } from '@/lib/localdb';
// Indicator watch: record every long / short call the indicators make from now on, follow each one with
// the same simulated exits, and keep score. Nothing here places a trade or touches the account.
//
// Candle calls are worked out from closed candles only, so if the page was shut for a while the missed
// candles are replayed and give the same calls. News calls cannot be replayed: they are recorded live.
import { FEE, futOf, TFS, type Tf } from './config';
import { loadHistory } from './history';
import { computeAll, DEFAULT_PARAMS, technicals, type IndSet } from './indicators';
import { features, HOLD, predict, RR, STOP_ATR, train, type Fit } from './model';
import type { NewsResult } from './news';
import { sentiment } from './sentiment';
import { ENTRY, terms } from './signal';
import type { Candle, Side } from './types';

export const SOURCES = {
  rules: 'Rules signal', model: 'Model from history', technicals: 'Technicals readout',
  supertrend: 'Supertrend flip', cross: 'EMA 20/50 cross', news: 'News lean (3h)',
} as const;
export type Source = keyof typeof SOURCES;

export interface Call {
  id: string; source: Source; sym: string; tf: string; side: Side;
  at: number;      // when the call was made
  from: number;    // open time of the first candle that can hit the stop or target
  entry: number; sl: number; tp: number;
  status: 'open' | 'target' | 'stop' | 'time' | 'void';
  exit?: number; end?: number; r?: number;
  ctx: { score: number | null; rsi: number | null; atrPct: number; news: string };   // for later study
}
export interface WatchState {
  active: boolean; startedAt: number | null; since: number;
  coins: string[]; tfs: string[]; calls: Call[];
  seen: Record<string, number>;                                // last candle checked, per coin|tf
  fits: Record<string, { fit: Fit; proven: boolean }>;         // model fitted when watching began
  newsLean: 'up' | 'down' | 'mixed';
}

const KEY = 'papertrader.watch.v1', EVERY = 15_000, CANDLES = 600, MAX_CALLS = 3000;
const fresh = (): WatchState => ({ active: false, startedAt: null, since: 0, coins: [], tfs: ['1m', '5m', '15m'], calls: [], seen: {}, fits: {}, newsLean: 'mixed' });

/** What each candle-based indicator calls at the close of candle i (null = nothing new). */
function signalAt(source: Source, cs: Candle[], I: IndSet, i: number, fit: Fit | undefined, feats: (number[] | null)[]): Side | null {
  if (source === 'rules') {
    const sum = (j: number) => terms(cs, I, j)?.reduce((s, t) => s + t.points, 0);
    const now = sum(i), before = sum(i - 1);
    if (now == null || before == null) return null;
    return now >= ENTRY && before < ENTRY ? 'long' : now <= -ENTRY && before > -ENTRY ? 'short' : null;
  }
  if (source === 'model') { const x = feats[i]; return fit && x ? predict(fit, x).side : null; }
  if (source === 'technicals') {
    const net = (j: number) => technicals(cs.slice(0, j + 1), I, DEFAULT_PARAMS).reduce((s, r) => s + r.vote, 0);
    const now = net(i), before = net(i - 1);
    return now >= 3 && before < 3 ? 'long' : now <= -3 && before > -3 ? 'short' : null;
  }
  if (source === 'supertrend') {
    const now = I.st.dir[i], before = I.st.dir[i - 1];
    return now && before && now !== before ? (now > 0 ? 'long' : 'short') : null;
  }
  if (source === 'cross') {
    const a = I.e1[i - 1], b = I.e2[i - 1], c = I.e1[i], d = I.e2[i];
    return a == null || b == null || c == null || d == null || (a > b) === (c > d) ? null : c > d ? 'long' : 'short';
  }
  return null;
}

/** Walk an open call through the candles up to index `upto`. A candle touching both counts as the stop. */
function follow(call: Call, cs: Candle[], ms: number, now: number, upto = cs.length - 1) {
  if (call.status !== 'open') return;
  if (cs[0].t > call.from) { call.status = 'void'; return; }   // too long ago to check
  const start = cs.findIndex(c => c.t >= call.from);
  if (start < 0) return;
  const long = call.side === 'long', d = long ? 1 : -1;
  for (let j = start; j <= upto; j++) {
    const c = cs[j];
    const stopped = long ? c.l <= call.sl : c.h >= call.sl, hit = long ? c.h >= call.tp : c.l <= call.tp;
    const timedOut = j - start >= HOLD - 1 && c.t + ms <= now;
    if (!stopped && !hit && !timedOut) continue;
    call.status = stopped ? 'stop' : hit ? 'target' : 'time';
    call.exit = stopped ? (long ? Math.min(c.o, call.sl) : Math.max(c.o, call.sl)) : hit ? call.tp : c.c;
    call.end = c.t;
    call.r = ((call.exit - call.entry) * d - FEE * (call.entry + call.exit)) / Math.abs(call.entry - call.sl);
    return;
  }
}

function open(source: Source, sym: string, tf: Tf, side: Side, entry: number, atr: number, from: number, at: number, ctx: Call['ctx']): Call {
  const d = side === 'long' ? 1 : -1, risk = STOP_ATR * atr;
  return { id: `${source}|${sym}|${tf.k}|${at}`, source, sym, tf: tf.k, side, at, from, entry, sl: entry - d * risk, tp: entry + d * risk * RR, status: 'open', ctx };
}

export class WatchStore {
  private state: WatchState = fresh();
  private subs = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;
  private news: { at: number; lean: WatchState['newsLean'] } = { at: 0, lean: 'mixed' };
  version = 0;
  note = '';          // what it is doing right now
  error = '';
  lastRun = 0;

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private bump() { this.version++; this.subs.forEach(f => f()); }
  get = () => this.state;

  load() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) this.state = { ...fresh(), ...s }; } catch { /* ignore */ }
    this.bump();
  }
  private save() { try { kvSet(KEY, JSON.stringify(this.state)); } catch { this.error = 'Browser storage is full: reset the session.'; } this.bump(); }

  /** Called when the app opens: carry on if a session was running. */
  resume() { this.load(); if (this.state.active) this.schedule(); return () => { clearInterval(this.timer); }; }
  private schedule() { clearInterval(this.timer); this.timer = setInterval(() => void this.cycle(), EVERY); void this.cycle(); }

  start(coin: string) {
    this.load();
    const now = Date.now(), s = this.state;
    s.active = true; s.startedAt ??= now; s.since = now; s.newsLean = 'mixed';
    if (!s.coins.length) s.coins = [coin];
    this.save(); this.schedule();
  }
  stop() { this.load(); this.state.active = false; clearInterval(this.timer); this.note = ''; this.save(); }
  reset() { clearInterval(this.timer); const { coins, tfs } = this.state; this.state = { ...fresh(), coins, tfs }; this.note = ''; this.error = ''; this.save(); }
  toggle(list: 'coins' | 'tfs', v: string) {
    this.load();
    const cur = this.state[list], next = cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v];
    if (!next.length) return;
    this.state[list] = next;
    if (!cur.includes(v)) this.state.since = Date.now();   // never back-fill a newly added market
    this.save(); if (this.state.active) void this.cycle();
  }

  /** One pass. Only one tab does it at a time, so two open tabs cannot double-count. */
  async cycle() {
    if (this.running) return;
    this.running = true;
    try {
      if (navigator.locks) await navigator.locks.request(KEY, { ifAvailable: true }, async lock => { if (lock) await this.pass(); else this.load(); });
      else await this.pass();
    } catch (e) { this.error = e instanceof Error ? e.message : 'failed'; this.bump(); }
    this.running = false;
  }

  private async newsLean() {
    if (Date.now() - this.news.at < 60_000) return this.news.lean;
    try {
      const r = await fetch('/api/news', { cache: 'no-store' });
      const d: NewsResult = await r.json(), m = sentiment(d.items, d.fetchedAt);
      this.news = { at: Date.now(), lean: m.count >= 3 ? m.lean : 'mixed' };
    } catch { /* keep the last reading */ }
    return this.news.lean;
  }

  private async pass() {
    this.load();
    if (!this.state.active) return;
    const errors: string[] = [], lean = await this.newsLean();
    const newsSide: Side | null = lean !== this.state.newsLean && lean !== 'mixed' ? (lean === 'up' ? 'long' : 'short') : null;
    const tfs = TFS.filter(t => this.state.tfs.includes(t.k));
    let newsDone = true;
    for (const sym of this.state.coins) for (const tf of tfs) {
      const key = `${sym}|${tf.k}`, ms = tf.sec * 1000;
      this.note = `Checking ${sym} ${tf.k}…`; this.bump();
      try {
        const { candles: cs } = await loadHistory(futOf(sym), tf, () => {}, CANDLES);
        this.load();                                   // stop / reset may have been pressed while waiting
        const s = this.state, now = Date.now();
        if (!s.active) { this.note = ''; this.bump(); return; }
        const last = cs.reduce((k, c, i) => (c.t + ms <= now ? i : k), -1);   // newest closed candle
        if (last < 200) throw new Error('not enough candles');
        const I = computeAll(cs, tf.sec, DEFAULT_PARAMS), fit = s.fits[key]?.fit, feats = features(cs).x;
        const calls = s.calls.filter(c => c.sym === sym && c.tf === tf.k);
        calls.forEach(c => { if (c.source === 'news') follow(c, cs, ms, now); });
        const add = (c: Call) => { if (!s.calls.some(x => x.id === c.id)) { s.calls.push(c); calls.push(c); } };
        const busy = (source: Source) => calls.some(c => c.source === source && c.status === 'open');
        const ctx = (i: number): Call['ctx'] => ({ score: terms(cs, I, i)?.reduce((a, t) => a + t.points, 0) ?? null, rsi: I.rsi[i], atrPct: ((I.atr[i] ?? 0) / cs[i].c) * 100, news: lean });

        for (let i = 200; i <= last; i++) {
          const closeAt = cs[i].t + ms;
          // skip what is already checked, and anything that closed before watching (re)started
          if (closeAt <= s.since || (s.seen[key] != null && cs[i].t <= s.seen[key]) || !I.atr[i]) continue;
          for (const source of Object.keys(SOURCES) as Source[]) {
            if (source === 'news') continue;
            calls.forEach(c => { if (c.source === source) follow(c, cs, ms, now, i); });
            if (busy(source)) continue;                 // one call at a time per indicator and market
            const side = signalAt(source, cs, I, i, fit, feats);
            if (side) add(open(source, sym, tf, side, cs[i + 1]?.o ?? cs[i].c, I.atr[i]!, closeAt, closeAt, ctx(i)));
          }
        }
        // news is not tied to a timeframe: it is judged on the shortest one being watched
        if (newsSide && tf.k === tfs[0].k && !busy('news') && I.atr[last]) {
          const c = cs[cs.length - 1];
          add(open('news', sym, tf, newsSide, c.c, I.atr[last]!, c.t + ms, now, ctx(last)));
        }
        calls.forEach(c => follow(c, cs, ms, now));
        s.seen[key] = cs[last].t;
        if (s.calls.length > MAX_CALLS) s.calls.splice(0, s.calls.length - MAX_CALLS);
        this.save();
      } catch (e) { errors.push(`${key.replace('|', ' ')}: ${e instanceof Error ? e.message : 'failed'}`); if (tf.k === tfs[0].k) newsDone = false; }
    }
    this.load();
    if (newsDone) this.state.newsLean = lean;
    this.lastRun = Date.now(); this.error = errors.join(' · '); this.save();
    await this.fitModels(tfs);
    this.note = ''; this.bump();
  }

  /** Fit any missing model, one per pass, so the other indicators are not held up. */
  private async fitModels(tfs: Tf[]) {
    for (const sym of this.state.coins) for (const tf of tfs) {
      const key = `${sym}|${tf.k}`;
      if (this.state.fits[key]) continue;
      this.note = `Fitting the model for ${sym} ${tf.k} (one time)…`; this.bump();
      try {
        const m = train((await loadHistory(futOf(sym), tf)).candles);
        this.load(); if (!this.state.active) return;
        this.state.fits[key] = { fit: m.fit, proven: m.proven }; this.save();
      } catch (e) { this.error = `Model ${sym} ${tf.k}: ${e instanceof Error ? e.message : 'failed'}`; }
      return;
    }
  }
}

export const watch = new WatchStore();

export interface Score { calls: number; open: number; closed: number; wins: number; winPct: number; avgR: number; totalR: number }
export function score(calls: Call[]): Score {
  const done = calls.filter(c => c.r != null), wins = done.filter(c => c.r! > 0).length, totalR = done.reduce((s, c) => s + c.r!, 0);
  return { calls: calls.length, open: calls.filter(c => c.status === 'open').length, closed: done.length, wins, winPct: done.length ? (wins / done.length) * 100 : 0, avgR: done.length ? totalR / done.length : 0, totalR };
}

export function toCsv(calls: Call[]) {
  const head = 'time,coin,timeframe,indicator,side,entry,stop,target,result,exit,R,score,rsi,atr_pct,news';
  const rows = calls.map(c => [new Date(c.at).toISOString(), c.sym, c.tf, SOURCES[c.source], c.side, c.entry, c.sl, c.tp, c.status, c.exit ?? '', c.r?.toFixed(3) ?? '', c.ctx.score?.toFixed(0) ?? '', c.ctx.rsi?.toFixed(1) ?? '', c.ctx.atrPct.toFixed(3), c.ctx.news].join(','));
  return [head, ...rows].join('\n');
}
