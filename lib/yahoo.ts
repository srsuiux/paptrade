// Server side: Yahoo Finance's public chart endpoint (no API key). Browsers cannot call it directly (CORS).
const UA = { 'User-Agent': 'Mozilla/5.0' };
export const okSymbol = (s: string) => /^[A-Za-z0-9=^.\-]{1,14}$/.test(s);

const cache = new Map<string, { at: number; data: any }>();
async function chart(symbol: string, interval: string, range: string, ttl: number) {
  const key = `${symbol}|${interval}|${range}`, hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`, { headers: UA, cache: 'no-store' });
  if (!r.ok) throw new Error('yahoo ' + r.status);
  const res = (await r.json())?.chart?.result?.[0];
  if (!res) throw new Error('no data');
  cache.set(key, { at: Date.now(), data: res });
  return res;
}

export async function quote(symbol: string) {
  const m = (await chart(symbol, '1m', '1d', 8000)).meta;
  return { price: m.regularMarketPrice as number, prev: (m.chartPreviousClose ?? m.previousClose) as number };
}

// seconds per candle -> [Yahoo interval, range, bucket seconds when Yahoo has no such interval]
const MAP: Record<number, [string, string, number?]> = {
  60: ['1m', '1d'], 300: ['5m', '5d'], 900: ['15m', '5d'], 3600: ['60m', '1mo'], 21600: ['60m', '3mo', 21600], 86400: ['1d', '1y'],
};
export async function candles(symbol: string, sec: number) {
  const [iv, range, bucket] = MAP[sec] ?? MAP[60];
  const res = await chart(symbol, iv, range, 5000), q = res.indicators.quote[0], ts: number[] = res.timestamp ?? [];
  let out = ts.map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] ?? 0 }))
    .filter(c => [c.o, c.h, c.l, c.c].every(v => typeof v === 'number' && isFinite(v)));
  if (bucket) {
    const ms = bucket * 1000, agg: typeof out = [];
    for (const c of out) {
      const b = Math.floor(c.t / ms) * ms, last = agg[agg.length - 1];
      if (last && last.t === b) { last.h = Math.max(last.h, c.h); last.l = Math.min(last.l, c.l); last.c = c.c; last.v += c.v; }
      else agg.push({ ...c, t: b });
    }
    out = agg;
  }
  return out;
}
