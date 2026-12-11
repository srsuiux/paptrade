// What traded inside one candle (and what is waiting in the order book now), from the exchange's public data.
//   buy  = someone paid the asking price (hit a seller's order)
//   sell = someone sold into a bid (hit a buyer's order)
import type { FutSym } from './config';
import { getJson } from './history';

export interface Trade { id: number; t: number; price: number; size: number; buy: boolean }   // size in coins
export interface Book { bids: [number, number][]; asks: [number, number][] }                   // [price, size in coins]
export type Venue = 'coinbase' | 'deribit';

const MAX_PAGES = 60, wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/* ---- Coinbase spot: trades are numbered, and `after=N` returns the 1000 before number N ---- */
type CbTrade = { trade_id: number; side: 'buy' | 'sell'; size: string; price: string; time: string };
const cbUrl = (fs: FutSym, q: string) => `https://api.exchange.coinbase.com/products/${fs.coinbase}/trades?${q}`;
// Coinbase reports the side of the WAITING order, so a "sell" print means the other party bought
const cbTrade = (x: CbTrade): Trade => ({ id: x.trade_id, t: Date.parse(x.time), price: +x.price, size: +x.size, buy: x.side === 'sell' });
const cbPage = async (fs: FutSym, q: string) => ((await getJson(cbUrl(fs, q))) as CbTrade[]).map(cbTrade);

/** A trade number just past `end`, so paging backwards from it starts inside the candle. */
async function cbSeek(fs: FutSym, end: number, alive: () => boolean) {
  const [latest] = await cbPage(fs, 'limit=1');
  if (!latest || latest.t < end) return undefined;          // candle still open: start from the newest
  let hi = latest.id + 1, lo = hi, step = 4000;
  while (alive()) {                                         // jump back until before the candle's end...
    lo = Math.max(1, hi - step);
    const [x] = await cbPage(fs, `limit=1&after=${lo}`);
    if (!x || x.t < end) break;
    hi = lo; step *= 2; await wait(110);
  }
  while (alive() && hi - lo > 900) {                        // ...then halve the gap
    const mid = Math.floor((lo + hi) / 2), [x] = await cbPage(fs, `limit=1&after=${mid}`);
    if (x && x.t >= end) hi = mid; else lo = mid;
    await wait(110);
  }
  return hi;
}

async function cbTrades(fs: FutSym, start: number, end: number, sinceId: number, alive: () => boolean, progress: (n: number) => void) {
  const out: Trade[] = [];
  let after = sinceId ? undefined : await cbSeek(fs, end, alive);
  for (let page = 0; page < MAX_PAGES && alive(); page++) {
    const got = await cbPage(fs, after ? `limit=1000&after=${after}` : 'limit=1000');
    if (!got.length) return { trades: out, partial: false };
    out.push(...got.filter(x => x.t >= start && x.t < end && x.id > sinceId));
    const oldest = got[got.length - 1];
    progress(out.length);
    if (oldest.t < start || oldest.id <= sinceId) return { trades: out, partial: false };
    after = oldest.id; await wait(110);
  }
  return { trades: out, partial: true };
}

/* ---- Deribit perpetual: trades by time range ---- */
type DbTrade = { trade_seq: number; timestamp: number; price: number; amount: number; direction: 'buy' | 'sell' };
async function dbTrades(fs: FutSym, start: number, end: number, sinceId: number, alive: () => boolean, progress: (n: number) => void) {
  const seen = new Map<number, Trade>();
  let from = start;
  for (let page = 0; page < MAX_PAGES && alive(); page++) {
    const r = (await getJson(`https://www.deribit.com/api/v2/public/get_last_trades_by_instrument_and_time?instrument_name=${fs.deribit}&start_timestamp=${from}&end_timestamp=${end - 1}&count=1000&sorting=asc`)).result;
    const got: DbTrade[] = r?.trades ?? [];
    // direction is the taker's; BTC and ETH amounts are in dollars
    for (const x of got) if (x.trade_seq > sinceId) seen.set(x.trade_seq, { id: x.trade_seq, t: x.timestamp, price: x.price, size: fs.linear ? x.amount : x.amount / x.price, buy: x.direction === 'buy' });
    progress(seen.size);
    if (!r?.has_more || !got.length) return { trades: [...seen.values()], partial: false };
    const next = got[got.length - 1].timestamp;
    from = next > from ? next : next + 1; await wait(110);
  }
  return { trades: [...seen.values()], partial: true };
}

/** Trades of the candle from `start` to `end`; with `sinceId`, only the newer ones. */
export function candleTrades(venue: Venue, fs: FutSym, start: number, end: number, sinceId: number, alive: () => boolean, progress: (n: number) => void) {
  return (venue === 'coinbase' ? cbTrades : dbTrades)(fs, start, end, sinceId, alive, progress);
}

export async function orderBook(venue: Venue, fs: FutSym): Promise<Book> {
  if (venue === 'coinbase') {
    const d = await getJson(`https://api.exchange.coinbase.com/products/${fs.coinbase}/book?level=2`);
    const rows = (a: string[][]) => a.slice(0, 1500).map(x => [+x[0], +x[1]] as [number, number]);
    return { bids: rows(d.bids), asks: rows(d.asks) };
  }
  const d = (await getJson(`https://www.deribit.com/api/v2/public/get_order_book?instrument_name=${fs.deribit}&depth=1000`)).result;
  const rows = (a: [number, number][]) => a.map(([p, s]) => [p, fs.linear ? s : s / p] as [number, number]);
  return { bids: rows(d.bids), asks: rows(d.asks) };
}

/** A round price step (1, 2 or 5 × a power of ten) giving about `rows` levels across `range`. */
export function stepFor(range: number, rows: number, price: number) {
  const raw = Math.max(range / rows, price * 1e-6), mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

export function footprint(trades: Trade[]) {
  let hi = -Infinity, lo = Infinity, buy = 0, sell = 0, value = 0, big: Trade | null = null;
  for (const x of trades) {
    hi = Math.max(hi, x.price); lo = Math.min(lo, x.price); value += x.price * x.size;
    if (x.buy) buy += x.size; else sell += x.size;
    if (!big || x.size > big.size) big = x;
  }
  const step = trades.length ? stepFor(hi - lo, 18, hi) : 1, rows = new Map<number, { buy: number; sell: number }>();
  for (const x of trades) {
    const k = Math.floor(x.price / step + 1e-9), row = rows.get(k) ?? { buy: 0, sell: 0 };
    if (x.buy) row.buy += x.size; else row.sell += x.size;
    rows.set(k, row);
  }
  const levels = [...rows].sort((a, b) => b[0] - a[0]).map(([k, v]) => ({ price: k * step, ...v }));
  return { levels, step, buy, sell, delta: buy - sell, count: trades.length, vwap: buy + sell ? value / (buy + sell) : 0, big };
}

/** Order book grouped into price steps: the `n` levels nearest the current price on each side. */
export function groupBook(book: Book, step: number, n = 10) {
  const side = (rows: [number, number][], up: boolean) => {
    const m = new Map<number, number>();
    for (const [p, s] of rows) { const k = up ? Math.ceil(p / step - 1e-9) : Math.floor(p / step + 1e-9); m.set(k, (m.get(k) ?? 0) + s); }
    return [...m].sort((a, b) => (up ? a[0] - b[0] : b[0] - a[0])).slice(0, n).map(([k, size]) => ({ price: k * step, size }));
  };
  return { asks: side(book.asks, true).reverse(), bids: side(book.bids, false) };
}
