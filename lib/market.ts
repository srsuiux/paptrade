import { DAY_TF, FUT_SYMS, TFS, futOf, type FutSym, type Tf } from './config';
import { KEEP, joinOlder, readCandles, writeCandles } from './candleCache';
import { coinbasePager, collect, deribitPager, type Pager } from './history';
import type { Candle, Mkt, Mode, Tick } from './types';

interface Provider {
  name: string; kind: 'futures' | 'spot' | 'delayed';
  history(t: Tf): Promise<Candle[]>;          // the latest candles, quickly
  older?(t: Tf): Pager;                       // further back, a page at a time (exchanges only)
  open(onTick: (t: Tick) => void, onClose: () => void): Promise<void>;
  close(): void;
}

function makeProvider(cfg: {
  name: string; kind: 'futures' | 'spot'; url: string; subscribe: unknown;
  older: (t: Tf) => Pager; parse: (m: any) => Tick[] | null;
}): Provider {
  let ws: WebSocket | null = null;
  return {
    name: cfg.name, kind: cfg.kind, older: cfg.older,
    async history(t) {
      const pager = cfg.older(t), h = await collect(pager, t.sec * 1000, undefined, Math.min(pager.size, 1500));
      if (h.length < 2) throw new Error('no data');
      return h;
    },
    open(onTick, onClose) {
      return new Promise<void>((resolve, reject) => {
        let got = false, done = false;
        const fail = (e: Error) => { if (!done) { done = true; reject(e); } };
        ws = new WebSocket(cfg.url);
        const to = setTimeout(() => { if (!got) { fail(new Error('timeout')); try { ws?.close(); } catch { /* */ } } }, 7000);
        ws.onopen = () => ws?.send(JSON.stringify(cfg.subscribe));
        ws.onmessage = ev => {
          let m: any; try { m = JSON.parse(ev.data); } catch { return; }
          const ticks = cfg.parse(m); if (!ticks) return;
          ticks.forEach(onTick);
          if (!got) { got = true; done = true; clearTimeout(to); resolve(); }
        };
        ws.onclose = () => { clearTimeout(to); if (got) onClose(); else fail(new Error('closed')); };
        ws.onerror = () => {};
      });
    },
    close() { if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch { /* */ } ws = null; } },
  };
}

// Real futures data: Deribit perpetuals (public, no API key)
const deribit = (fs: FutSym) => makeProvider({
  name: `Deribit ${fs.deribit}`, kind: 'futures', url: 'wss://www.deribit.com/ws/api/v2',
  subscribe: { jsonrpc: '2.0', id: 1, method: 'public/subscribe', params: { channels: [`ticker.${fs.deribit}.100ms`, `trades.${fs.deribit}.100ms`] } },
  older: t => deribitPager(fs, t),
  parse(m) {
    if (m.method !== 'subscription') return null;
    const { channel, data } = m.params;
    if (channel.startsWith('ticker.')) {
      const s = data.stats || {};
      return [{ price: data.last_price, mark: data.mark_price, index: data.index_price, funding: data.funding_8h, oi: data.open_interest,
                high24: s.high, low24: s.low, chg24: s.price_change, ts: data.timestamp, size: 0 }];
    }
    if (channel.startsWith('trades.')) return data.map((t: any) => ({ price: t.price, size: fs.linear ? t.amount : t.amount / t.price, ts: t.timestamp }));
    return null;
  },
});

// Fallback if the futures feed is blocked in your region: Coinbase spot
const coinbase = (fs: FutSym) => makeProvider({
  name: `Coinbase ${fs.coinbase} spot`, kind: 'spot', url: 'wss://ws-feed.exchange.coinbase.com',
  subscribe: { type: 'subscribe', product_ids: [fs.coinbase], channels: ['ticker'] },
  older: t => coinbasePager(fs, t),
  parse(m) {
    if (m.type !== 'ticker' || !m.price) return null;
    const p = +m.price, o = +m.open_24h;
    return [{ price: p, size: +m.last_size || 0, mark: p, high24: +m.high_24h, low24: +m.low_24h, chg24: o ? ((p - o) / o) * 100 : null, ts: Date.parse(m.time) || Date.now() }];
  },
});

// Stocks, index / commodity futures and forex: Yahoo Finance through our own /api routes. Polled, and some markets are delayed.
const yahoo = (fs: FutSym): Provider => {
  let timer: ReturnType<typeof setInterval> | undefined, prevClose: number | null = null;
  return {
    name: `Yahoo Finance ${fs.yahoo}`, kind: 'delayed',
    async history(t) {
      const r = await fetch(`/api/market?symbol=${encodeURIComponent(fs.yahoo ?? '')}&sec=${t.sec}`);
      const d = await r.json();
      if (!r.ok || !d.candles || d.candles.length < 2) throw new Error('no data');
      return d.candles as Candle[];
    },
    open(onTick) {
      const poll = async () => {
        const r = await fetch(`/api/quotes?symbols=${encodeURIComponent(fs.yahoo ?? '')}`);
        const q = (await r.json())[fs.yahoo ?? ''];
        if (!q || !isFinite(q.price)) throw new Error('no quote');
        prevClose = q.prev;
        onTick({ price: q.price, mark: q.price, size: 0, chg24: prevClose ? ((q.price - prevClose) / prevClose) * 100 : null, ts: Date.now() });
      };
      return poll().then(() => { timer = setInterval(() => { poll().catch(() => {}); }, 2000); });
    },
    close() { clearInterval(timer); timer = undefined; },
  };
};

/** Where a market's prices come from, best first. */
const providersFor = (fs: FutSym) => (fs.yahoo ? [yahoo(fs)] : fs.deribit ? [deribit(fs), coinbase(fs)] : [coinbase(fs)]);

/** The latest one-minute candles from the same source the chart would use, and whether that source runs late. */
export async function minuteCandles(fs: FutSym): Promise<{ candles: Candle[]; delayed: boolean }> {
  for (const p of providersFor(fs)) {
    try { const candles = await p.history(TFS.find(t => t.sec === 60)!); if (candles.length > 1) return { candles, delayed: p.kind === 'delayed' }; }
    catch { /* try the next source */ } finally { p.close(); }
  }
  throw new Error('No prices for this market');
}

/** Live prices, without candles, for markets with an open trade that are not on the chart: their stops, targets and
 *  liquidations must fire too. Uses the same sources as the chart, and never simulated prices. */
export class PriceWatch {
  onPrice: (sym: string, price: number) => void = () => {};
  onLost: (sym: string) => void = () => {};       // no source can be reached: the last price can no longer be trusted
  private live = new Map<string, () => void>();   // symbol → stop

  /** Watch exactly these markets. */
  sync(syms: string[]) {
    for (const [sym, stop] of [...this.live]) if (!syms.includes(sym)) { this.live.delete(sym); stop(); }
    for (const sym of syms) {
      const fs = FUT_SYMS.find(f => f.sym === sym);   // not futOf: an unknown market must never get another one's price
      if (fs && !this.live.has(sym)) this.live.set(sym, this.run(fs));
    }
  }
  stop() { this.sync([]); }

  private run(fs: FutSym): () => void {
    let gone = false, now: Provider | null = null, timer: ReturnType<typeof setTimeout> | undefined;
    const connect = async () => {
      for (const p of providersFor(fs)) {
        now = p;
        try {
          await p.open(t => { if (!gone && now === p && t.price > 0 && isFinite(t.price)) this.onPrice(fs.sym, t.price); }, () => { if (!gone) timer = setTimeout(connect, 2000); });
          if (gone) p.close();
          return;
        } catch { p.close(); if (gone) return; }
      }
      this.onLost(fs.sym); timer = setTimeout(connect, 5000);
    };
    connect();
    return () => { gone = true; clearTimeout(timer); now?.close(); };
  }
}

const WEEK = 7 * 86400;
/** How many candles to have loaded: at least a week, and enough for the long averages. */
const wanted = (t: Tf) => Math.max(1500, Math.ceil(WEEK / t.sec));

export function genDemo(t: Tf, base: number): Candle[] {
  const n = wanted(t), ms = t.sec * 1000, end = Math.floor(Date.now() / ms) * ms, sig = 0.0007 * Math.sqrt(t.sec / 60);
  let p = base * (1 - 0.01 * Math.random()), drift = 0;
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const o = p; let h = o, l = o;
    drift = drift * 0.9 + (Math.random() - 0.5) * sig * 0.03;
    for (let k = 0; k < 8; k++) { p *= 1 + drift + (Math.random() - 0.5) * sig * 0.9; h = Math.max(h, p); l = Math.min(l, p); }
    out.push({ t: end - (n - 1 - i) * ms, o, h, l, c: p, v: 0.5 + Math.random() * 4 });
  }
  return out;
}

const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
const emptyMkt = (): Mkt => ({ price: null, mark: null, index: null, funding: null, oi: null, high24: null, low24: null, chg24: null });

/** Live price + candle feed for ONE futures symbol at a time. Not a React object: components subscribe to it. */
export class MarketFeed {
  fs: FutSym = FUT_SYMS[0];
  tf: Tf = TFS[0];
  candles: Candle[] = [];
  daily: Candle[] = [];       // for prior-day high / low / close
  mkt: Mkt = emptyMkt();
  mode: Mode = 'connecting';
  status = { kind: '' as '' | 'live' | 'warn', text: 'Connecting…' };
  srcName = 'Perpetual futures';
  version = 0;
  loadingHist = false;
  onPrice: (sym: string, price: number) => void = () => {};
  onMode: (mode: Mode) => void = () => {};
  keepReal: () => boolean = () => false;   // true: keep trying instead of switching to simulated prices

  private gen = 0; private everLive = false;
  private provider: Provider | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private demoTimer: ReturnType<typeof setInterval> | undefined;
  protected tickers = new Set<() => void>();   // fires every tick (chart)
  private watchers = new Set<() => void>();  // throttled, for React
  private pending = false;
  private series = '';          // cache key of the candles on the chart; '' when they are not real
  private hgen = 0;             // changes whenever the candle series is replaced
  filling: Promise<void> | null = null;   // older candles on their way
  private noOlder = false; private retryOlder = 0;
  private saver: ReturnType<typeof setInterval> | undefined;

  onTickEvent = (fn: () => void) => { this.tickers.add(fn); return () => { this.tickers.delete(fn); }; };
  subscribe = (fn: () => void) => { this.watchers.add(fn); return () => { this.watchers.delete(fn); }; };
  getVersion = () => this.version;
  protected bump(now = false) {
    const fire = () => { this.pending = false; this.version++; this.watchers.forEach(w => w()); };
    if (now) { fire(); return; }
    if (!this.pending) { this.pending = true; setTimeout(fire, 250); }
  }
  private setStatus(kind: '' | 'live' | 'warn', text: string) { this.status = { kind, text }; this.bump(true); }

  async start() {
    const g = ++this.gen; clearTimeout(this.retry); clearInterval(this.demoTimer);
    this.provider?.close(); this.provider = null;
    const fs = this.fs, tf = this.tf;
    this.save(); this.series = ''; this.hgen++; this.filling = null; this.loadingHist = false;
    this.mode = 'connecting'; this.daily = []; this.candles = []; this.mkt = emptyMkt(); this.bump(true); this.tickers.forEach(t => t());
    for (const p of providersFor(fs)) {
      try {
        this.setStatus('', `Connecting to ${p.name}…`);
        const h = await withTimeout(p.history(tf), 7000);
        if (g !== this.gen) { p.close(); return; }
        if (!h || h.length < 2) throw new Error('empty');
        const saved = await readCandles(this.keyOf(p, tf));
        if (g !== this.gen) { p.close(); return; }
        this.candles = joinOlder(saved, h); this.mkt.price = h[h.length - 1].c;
        await p.open(t => { if (g === this.gen) this.tick(t); }, () => this.streamClosed(g));
        if (g !== this.gen) { p.close(); return; }
        this.provider = p; this.goLive(p); return;
      } catch { p.close(); if (g !== this.gen) return; }
    }
    if (g !== this.gen) return;
    if (this.everLive || this.keepReal()) { this.setStatus('warn', 'Connection lost · retrying…'); this.retry = setTimeout(() => this.start(), 5000); return; }
    this.goDemo();
  }

  private streamClosed(g: number) {
    if (g !== this.gen || this.mode !== 'live') return;
    this.mode = 'connecting'; this.setStatus('warn', 'Connection lost · reconnecting…');
    this.retry = setTimeout(() => this.start(), 2000);
  }
  private goLive(p: Provider) {
    const g = this.gen;
    this.adopt(p, this.tf);
    clearInterval(this.saver); this.saver = setInterval(() => this.save(), 60000);
    p.history(DAY_TF).then(d => { if (g === this.gen) { this.daily = d; this.tickers.forEach(t => t()); } }).catch(() => {});
    this.mode = 'live'; this.everLive = true; clearInterval(this.demoTimer);
    this.srcName = p.kind === 'futures' ? 'Deribit perpetual' : p.kind === 'delayed' ? 'Yahoo Finance · may be delayed' : 'Coinbase spot';
    this.status = { kind: 'live', text: p.kind === 'futures' ? `LIVE · ${p.name}` : p.kind === 'delayed' ? `${p.name} · refreshed every few seconds, some markets delayed up to 15 min` : `LIVE · ${p.name} (futures feed unreachable, using spot price)` };
    this.onMode('live'); this.bump(true); this.tickers.forEach(t => t());
  }
  private goDemo() {
    this.mode = 'demo'; this.candles = genDemo(this.tf, this.fs.demoBase);
    const p = this.candles[this.candles.length - 1].c;
    this.mkt = { ...emptyMkt(), price: p, mark: p, index: p, funding: 0.0001 };
    this.daily = genDemo(DAY_TF, p);
    this.srcName = 'Simulated prices';
    this.status = { kind: 'warn', text: 'DEMO · simulated prices, no live connection' };
    this.onMode('demo');
    let drift = 0; const g = this.gen;
    clearInterval(this.demoTimer);
    this.demoTimer = setInterval(() => {
      if (g !== this.gen) return;
      drift = drift * 0.9 + (Math.random() - 0.5) * 0.00002;
      const price = (this.mkt.price as number) * (1 + drift + (Math.random() - 0.5) * 0.0004);
      this.tick({ price, mark: price, index: price, funding: 0.0001, size: Math.random() * 0.4, ts: Date.now() });
    }, 400);
    this.bump(true); this.tickers.forEach(t => t());
  }

  private tick(t: Tick) {
    if (t.price == null || !isFinite(t.price)) return;
    const m = this.mkt; m.price = t.price;
    for (const k of ['mark', 'index', 'funding', 'oi', 'high24', 'low24', 'chg24'] as const) { const v = t[k]; if (v != null && isFinite(v)) m[k] = v; }
    const cs = this.candles;
    if (!this.loadingHist && cs.length) {
      const ms = this.tf.sec * 1000, c = cs[cs.length - 1], at = t.ts || Date.now();
      // daily candles do not all start at midnight UTC (Deribit's start at 08:00), so count on from the last one
      const b = this.tf.sec >= 86400 ? c.t + Math.floor((at - c.t) / ms) * ms : Math.floor(at / ms) * ms;
      if (b > c.t) {
        cs.push({ t: b, o: c.c, h: Math.max(c.c, t.price), l: Math.min(c.c, t.price), c: t.price, v: t.size || 0 });
        if (cs.length > KEEP) cs.shift();
      } else { c.c = t.price; c.h = Math.max(c.h, t.price); c.l = Math.min(c.l, t.price); c.v += t.size || 0; }
    }
    this.onPrice(this.fs.sym, t.price);
    this.tickers.forEach(f => f()); this.bump();
  }

  private keyOf(p: Provider, tf: Tf) { return `${p.name}|${tf.k}`; }
  private save() { if (this.series && this.candles.length > 1) writeCandles(this.series, this.candles); }
  /** The candles now on the chart are real ones for this provider and timeframe: keep them, and fill in up to a week. */
  private adopt(p: Provider, tf: Tf) {
    this.series = this.keyOf(p, tf); this.noOlder = !p.older; this.retryOlder = 0; this.filling = null;
    const want = wanted(tf);
    if (this.candles.length < want) this.loadBack(this.candles[this.candles.length - 1].t - (want - 1) * tf.sec * 1000).then(() => this.save());
    else this.save();
  }
  /** Load older candles until the chart reaches back to `from`, or the source has no more. */
  async loadBack(from: number): Promise<void> {
    const h = this.hgen;
    while (this.filling) await this.filling;   // one load at a time
    const p = this.provider, tf = this.tf;
    if (h !== this.hgen || this.noOlder || !p?.older || !this.series || Date.now() < this.retryOlder) return;
    const job = this.fill(p.older(tf), tf.sec * 1000, from, h).finally(() => { if (this.filling === job) this.filling = null; });
    this.filling = job;
    return job;
  }
  private async fill(pager: Pager, ms: number, from: number, h: number) {
    try {
      while (h === this.hgen && this.candles.length < KEEP && this.candles[0].t > from) {
        const got = await collect(pager, ms, undefined, Math.min(pager.size, KEEP - this.candles.length), this.candles[0].t);
        if (h !== this.hgen) return;
        const older = got.filter(c => c.t < this.candles[0].t);
        if (!older.length) { this.noOlder = true; break; }
        this.candles = older.concat(this.candles);
        this.tickers.forEach(t => t()); this.bump();
      }
    } catch { this.retryOlder = Date.now() + 15000; }   // offline or rate limited: try again later
  }

  setSymbol(sym: string) { if (sym === this.fs.sym) return; this.fs = futOf(sym); this.everLive = false; this.start(); }

  async setTf(tf: Tf) {
    if (this.mode === 'connecting') { this.tf = tf; this.start(); return; }   // the load in flight is for the old timeframe
    this.save();
    this.tf = tf;
    const p = this.provider, h = ++this.hgen;
    this.series = ''; this.filling = null;
    if (this.mode === 'live' && p) {
      this.loadingHist = true;
      try {
        const [fresh, saved] = await Promise.all([p.history(tf), readCandles(this.keyOf(p, tf))]);
        if (h !== this.hgen) return;   // another timeframe was picked while this one loaded
        this.candles = joinOlder(saved, fresh); this.loadingHist = false; this.adopt(p, tf);
      } catch { if (h !== this.hgen) return; this.loadingHist = false; this.start(); return; }   // never show one timeframe's candles as another's
    } else if (this.mode === 'demo') this.candles = genDemo(tf, this.mkt.price ?? this.fs.demoBase);
    this.tickers.forEach(t => t()); this.bump(true);
  }

  stop() { this.save(); this.series = ''; this.hgen++; this.gen++; this.loadingHist = false; clearTimeout(this.retry); clearInterval(this.demoTimer); clearInterval(this.saver); this.provider?.close(); this.provider = null; }
}
