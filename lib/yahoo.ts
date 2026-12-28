import { aggregate } from './history';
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
  const res = await chart(symbol, '1m', '1d', 2000), m = res.meta;
  const closes = ((res.indicators?.quote?.[0]?.close ?? []) as unknown[]).filter((v): v is number => typeof v === 'number' && isFinite(v));
  return { price: m.regularMarketPrice as number, prev: (m.chartPreviousClose ?? m.previousClose) as number, spark: thin(closes, 40) };
}
/** At most `n` values, evenly picked, always ending on the latest: enough for a sparkline. */
const thin = (v: number[], n: number) => (v.length <= n ? v : Array.from({ length: n }, (_, i) => v[Math.round((i * (v.length - 1)) / (n - 1))]));

// seconds per candle -> [Yahoo interval, range, bucket seconds when Yahoo has no such interval]. Each covers more than a week.
const MAP: Record<number, [string, string, number?]> = {
  60: ['1m', '8d'], 180: ['1m', '8d', 180], 300: ['5m', '1mo'], 900: ['15m', '1mo'], 1800: ['30m', '1mo'],
  3600: ['60m', '6mo'], 14400: ['60m', '6mo', 14400], 21600: ['60m', '6mo', 21600], 86400: ['1d', '2y'],
};
export async function candles(symbol: string, sec: number) {
  const [iv, range, bucket] = MAP[sec] ?? MAP[60];
  const res = await chart(symbol, iv, range, 5000), q = res.indicators.quote[0], ts: number[] = res.timestamp ?? [];
  const out = ts.map((t, i) => ({ t: t * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i], v: q.volume[i] ?? 0 }))
    .filter(c => [c.o, c.h, c.l, c.c].every(v => typeof v === 'number' && isFinite(v)));
  return bucket ? aggregate(out, bucket * 1000) : out;
}

/** Does this ticker exist? Returns what the add-a-stock box needs, or null. Only stocks and ETFs. */
export async function lookup(symbol: string) {
  try {
    const m = (await chart(symbol, '1d', '5d', 30000)).meta;
    const type = String(m.instrumentType ?? '');
    if (type !== 'EQUITY' && type !== 'ETF') return { error: `${symbol} is a ${type.toLowerCase() || 'different kind of'} market, not a stock or ETF.` };
    if (m.currency !== 'USD') return { error: `${symbol} trades in ${m.currency ?? 'another currency'}. Only US dollar stocks can be added.` };
    const price = Number(m.regularMarketPrice);
    if (!(price > 0)) return { error: `No price for ${symbol} yet.` };
    return { sym: symbol, name: String(m.longName || m.shortName || symbol), price, exchange: String(m.fullExchangeName ?? m.exchangeName ?? '') };
  } catch { return null; }
}

/** Search tickers and company names (stocks and ETFs only). */
export async function search(q: string) {
  const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0`, { headers: UA, cache: 'no-store' });
  if (!r.ok) throw new Error('yahoo ' + r.status);
  const list: any[] = (await r.json())?.quotes ?? [];
  return list.filter(x => (x.quoteType === 'EQUITY' || x.quoteType === 'ETF') && /^[A-Z0-9.\-]{1,10}$/.test(x.symbol ?? ''))
    .map(x => ({ symbol: x.symbol as string, name: String(x.longname || x.shortname || x.symbol), exchange: String(x.exchDisp || x.exchange || '') }));
}
