// A long run of past candles for the model: far more than the chart loads.
import type { FutSym, Tf } from './config';
import type { Candle } from './types';

export const HISTORY = 15000;

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
export async function getJson(url: string) {
  for (let tries = 0; ; tries++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (r.status === 429 && tries < 4) { await wait(800 * (tries + 1)); continue; }   // rate limited
    if (!r.ok) throw new Error(`history request failed (${r.status})`);
    return r.json();
  }
}

type Page = (from: number, to: number) => Promise<Candle[]>;

/** Walk backwards one page at a time until there are enough candles or the exchange has no more. */
async function collect(page: Page, ms: number, size: number, onProgress: (n: number) => void, want = HISTORY) {
  const byTime = new Map<number, Candle>();
  let to = Math.floor(Date.now() / ms) * ms, empty = 0;
  while (byTime.size < want && empty < 2) {
    const from = to - size * ms, got = await page(from, to);
    const before = byTime.size;
    for (const c of got) byTime.set(c.t, c);
    empty = byTime.size === before ? empty + 1 : 0;
    to = from;
    onProgress(Math.min(byTime.size, want));
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t).slice(-want);
}

/** Futures candles from Deribit, or Coinbase spot if that is unreachable (same order as the chart's feed). */
export async function loadHistory(fs: FutSym, tf: Tf, onProgress: (n: number) => void = () => {}, want = HISTORY): Promise<{ candles: Candle[]; source: string }> {
  const ms = tf.sec * 1000;
  if (fs.deribit) try {
    const candles = await collect(async (from, to) => {
      const d = (await getJson(`https://www.deribit.com/api/v2/public/get_tradingview_chart_data?instrument_name=${fs.deribit}&start_timestamp=${from}&end_timestamp=${to}&resolution=${tf.dres}`)).result;
      return (d?.ticks ?? []).map((t: number, i: number) => ({ t, o: d.open[i], h: d.high[i], l: d.low[i], c: d.close[i], v: d.volume[i] }));
    }, ms, Math.min(4000, want), onProgress, want);
    if (candles.length > 1) return { candles, source: 'Deribit perpetual' };
  } catch { /* try spot */ }
  const candles = await collect(async (from, to) => {
    const a = await getJson(`https://api.exchange.coinbase.com/products/${fs.coinbase}/candles?granularity=${tf.cb}&start=${new Date(from).toISOString()}&end=${new Date(to - ms).toISOString()}`);
    await wait(120);   // stay under the public rate limit
    return (a as number[][]).map(x => ({ t: x[0] * 1000, o: x[3], h: x[2], l: x[1], c: x[4], v: x[5] }));
  }, ms, 300, onProgress, want);
  return { candles, source: 'Coinbase spot' };
}
