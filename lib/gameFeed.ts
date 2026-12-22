'use client';
// Live BTC-PERP and ETH-PERP prices for the game.
// Streams the Deribit perpetual ticker over a websocket (smooth, ~4 points a second). If that is blocked it polls Deribit,
// then Coinbase spot, then makes up a random walk. On start it seeds the last few minutes from recent trades,
// so the chart is full straight away and a call can still be settled at its exact time after a reload.
import { useEffect, useRef, useState } from 'react';
import { GSYMS, type GSym } from './game';

export type FeedMode = 'connecting' | 'futures' | 'spot' | 'demo';
export interface Pt { t: number; p: number }
export interface Feed {
  price: Record<GSym, number | null>;
  hist: Record<GSym, Pt[]>;          // oldest first
  sig: Record<GSym, number>;         // volatility per square-root second (log returns)
  mode: FeedMode;
  seeded: boolean;                   // recent history has been loaded (or failed to load)
}

const SYMS: GSym[] = ['BTC', 'ETH'];
const DEFAULT_SIG = 0.55 / Math.sqrt(365 * 24 * 3600);   // ~55% a year if candles cannot be loaded
const STEP = 250;                  // one chart point every 250 ms
const KEEP = 10 * 60 * 1000;       // keep ten minutes (a 5-minute call plus the past shown before it)
const SEED = 4 * 60 * 1000;        // seed four minutes

async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Volatility from the last few hours of one-minute candles. */
async function loadSig(sym: GSym): Promise<number> {
  try {
    const end = Date.now(), start = end - 3 * 3600 * 1000;
    const d = (await getJson(`https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${GSYMS[sym].deribit}&start_timestamp=${start}&end_timestamp=${end}&resolution=1`)).result;
    const c: number[] = d?.close ?? [];
    const r: number[] = [];
    for (let i = 1; i < c.length; i++) if (c[i] > 0 && c[i - 1] > 0) r.push(Math.log(c[i] / c[i - 1]));
    if (r.length < 20) return DEFAULT_SIG;
    const m = r.reduce((a, b) => a + b, 0) / r.length;
    const sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1));
    return Math.max(DEFAULT_SIG * 0.25, sd / Math.sqrt(60));
  } catch { return DEFAULT_SIG; }
}

/** The last few minutes of trades, as one point a second (each second carries the last trade price so far). */
async function loadSeed(sym: GSym): Promise<Pt[]> {
  const end = Date.now(), start = end - SEED;
  let trades: Pt[] = [];
  try {
    const d = await getJson(`https://www.deribit.com/api/v2/public/get_last_trades_by_instrument_and_time?instrument_name=${GSYMS[sym].deribit}&start_timestamp=${start}&end_timestamp=${end}&count=1000&sorting=desc`);
    trades = (d?.result?.trades ?? []).map((x: { timestamp: number; price: number }) => ({ t: x.timestamp, p: x.price }));
  } catch { /* try spot */ }
  if (trades.length < 2) try {
    const a = await getJson(`https://api.exchange.coinbase.com/products/${GSYMS[sym].coinbase}/trades?limit=1000`);
    trades = (a as { time: string; price: string }[]).map(x => ({ t: Date.parse(x.time), p: +x.price })).filter(x => x.t >= start);
  } catch { /* no seed */ }
  if (trades.length < 2) return [];
  trades.sort((a, b) => a.t - b.t);
  const out: Pt[] = [];
  let i = 0, last = trades[0].p;
  for (let t = Math.ceil(trades[0].t / 1000) * 1000; t <= end; t += 1000) {
    while (i < trades.length && trades[i].t <= t) last = trades[i++].p;
    out.push({ t, p: last });
  }
  return out;
}

/** The price at time t (the last point at or before it). */
export function priceAt(hist: Pt[], t: number): number | null {
  let v: number | null = null;
  for (const x of hist) { if (x.t > t) break; v = x.p; }
  return v;
}

export function useGameFeed(): Feed {
  const [feed, setFeed] = useState<Feed>({ price: { BTC: null, ETH: null }, hist: { BTC: [], ETH: [] }, sig: { BTC: DEFAULT_SIG, ETH: DEFAULT_SIG }, mode: 'connecting', seeded: false });
  const latest = useRef<Record<GSym, number | null>>({ BTC: null, ETH: null });
  const mode = useRef<FeedMode>('connecting');
  const sig = useRef<Record<GSym, number>>({ BTC: DEFAULT_SIG, ETH: DEFAULT_SIG });

  useEffect(() => {
    let alive = true, ws: WebSocket | null = null, wsOk = false, pollId: ReturnType<typeof setInterval> | null = null, retry: ReturnType<typeof setTimeout> | null = null;

    Promise.all(SYMS.map(loadSig)).then(([b, e]) => { if (!alive) return; sig.current = { BTC: b, ETH: e }; setFeed(f => ({ ...f, sig: { BTC: b, ETH: e } })); });
    Promise.all(SYMS.map(loadSeed)).then(([b, e]) => {
      if (!alive) return;
      setFeed(f => {
        const hist = { ...f.hist };
        ([['BTC', b], ['ETH', e]] as [GSym, Pt[]][]).forEach(([s, seed]) => {
          const firstLive = f.hist[s][0]?.t ?? Infinity;
          hist[s] = [...seed.filter(x => x.t < firstLive), ...f.hist[s]];
          if (latest.current[s] == null && seed.length) latest.current[s] = seed[seed.length - 1].p;
        });
        return { ...f, hist, seeded: true };
      });
    });

    // REST fallback, one request a second while the websocket is down
    const pollOne = async (sym: GSym): Promise<FeedMode> => {
      try { const d = await getJson(`https://www.deribit.com/api/v2/public/ticker?instrument_name=${GSYMS[sym].deribit}`); const p = +d?.result?.last_price; if (p > 0) { latest.current[sym] = p; return 'futures'; } } catch { /* spot */ }
      try { const d = await getJson(`https://api.exchange.coinbase.com/products/${GSYMS[sym].coinbase}/ticker`); const p = +d?.price; if (p > 0) { latest.current[sym] = p; return 'spot'; } } catch { /* demo */ }
      const base = latest.current[sym] ?? GSYMS[sym].demoBase;
      const z = Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random());
      latest.current[sym] = +(base * Math.exp(sig.current[sym] * z)).toFixed(2);
      return 'demo';
    };
    const startPolling = () => {
      if (pollId || !alive) return;
      let busy = false;
      const run = async () => {
        if (busy || wsOk) return; busy = true;
        try { const m = await Promise.all(SYMS.map(pollOne)); mode.current = m.includes('demo') ? 'demo' : m.includes('spot') ? 'spot' : 'futures'; } finally { busy = false; }
      };
      run(); pollId = setInterval(run, 1000);
    };
    const stopPolling = () => { if (pollId) { clearInterval(pollId); pollId = null; } };

    const connect = () => {
      if (!alive) return;
      try { ws = new WebSocket('wss://www.deribit.com/ws/api/v2'); } catch { startPolling(); return; }
      const giveUp = setTimeout(() => { if (!wsOk) { startPolling(); try { ws?.close(); } catch { /* */ } } }, 6000);
      ws.onopen = () => ws?.send(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'public/subscribe', params: { channels: SYMS.map(s => `ticker.${GSYMS[s].deribit}.100ms`) } }));
      ws.onmessage = ev => {
        let m: any; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.method !== 'subscription') return;
        const sym = SYMS.find(s => m.params.channel.includes(GSYMS[s].deribit)); const p = +m.params.data?.last_price;
        if (!sym || !(p > 0)) return;
        latest.current[sym] = p;
        if (!wsOk) { wsOk = true; mode.current = 'futures'; clearTimeout(giveUp); stopPolling(); }
      };
      ws.onclose = () => { clearTimeout(giveUp); wsOk = false; if (!alive) return; startPolling(); retry = setTimeout(connect, 8000); };
      ws.onerror = () => {};
    };
    connect();

    // sample the latest prices into the chart history
    const sample = setInterval(() => {
      const now = Math.floor(Date.now() / STEP) * STEP;
      if (latest.current.BTC == null && latest.current.ETH == null) return;
      setFeed(f => {
        const price = { ...latest.current }, hist = { ...f.hist };
        SYMS.forEach(s => {
          const p = latest.current[s]; if (p == null) return;
          const h = f.hist[s], cut = now - KEEP;
          let start = 0; while (start < h.length && h[start].t < cut) start++;
          hist[s] = (h.length && h[h.length - 1].t >= now ? h.slice(start, -1) : h.slice(start)).concat({ t: now, p });
        });
        return { ...f, price, hist, mode: mode.current };
      });
    }, STEP);

    return () => { alive = false; clearInterval(sample); stopPolling(); if (retry) clearTimeout(retry); if (ws) { ws.onclose = null; try { ws.close(); } catch { /* */ } } };
  }, []);

  return feed;
}
