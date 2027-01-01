// Server side of the /jc wallet: the file it lives in and the prices it trades at. The browser never sends a price.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TFS, type FutSym } from './config';
import { coinbasePager, deribitPager, getJson } from './history';
import { Refused, jcMarket, newWallet, priceKey, settle, type JcWallet } from './jcWallet';
import { candles as yahooCandles } from './yahoo';
import type { Candle } from './types';

const DIR = process.env.JC_DATA_DIR || path.join(process.cwd(), '.data');
const FILE = path.join(DIR, 'jc-wallet.json'), KEY = path.join(DIR, 'jc-key');
const missing = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

async function key(): Promise<string> {
  try { return await readFile(KEY, 'utf8'); } catch (e) { if (!missing(e)) throw e; }
  await mkdir(DIR, { recursive: true });
  const k = randomBytes(32).toString('hex');
  await writeFile(KEY, k, { mode: 0o600 });
  return k;
}
const sign = async (body: string) => createHmac('sha256', await key()).update(body).digest('hex');

/** The saved wallet. A file edited by hand no longer matches its signature and is refused. */
export async function load(): Promise<JcWallet> {
  let raw: string;
  try { raw = await readFile(FILE, 'utf8'); } catch (e) { if (missing(e)) return newWallet(); throw e; }
  const { body, sig } = JSON.parse(raw) as { body: string; sig: string };
  const want = Buffer.from(await sign(body)), got = Buffer.from(String(sig));
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new Refused('The wallet file was changed outside the app, so trading is locked.');
  return JSON.parse(body) as JcWallet;
}
export async function save(w: JcWallet) {
  const body = JSON.stringify(w), sig = await sign(body);
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE + '.tmp', JSON.stringify({ body, sig }));
  await rename(FILE + '.tmp', FILE);
}

// one change at a time, so two quick clicks cannot spend the same money
let queue: Promise<unknown> = Promise.resolve();
export function locked<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

const MIN = TFS.find(t => t.sec === 60)!;
export interface Quote { price: number; candles: Candle[] }

/** The latest price and the one-minute candles since `since`, from the sources the chart uses. */
export async function quoteSince(fs: FutSym, since: number, spot = false): Promise<Quote> {
  const now = Date.now(), end = Math.floor(now / 60000) * 60000 + 60000;
  const from = Math.min(Math.floor(since / 60000) * 60000, end - 15 * 60000);
  const pages = async (pager: ReturnType<typeof deribitPager>) => {
    const out: Candle[] = [];
    for (let a = Math.max(from, end - 7 * 86400000); a < end; a += pager.size * 60000) out.push(...await pager.page(a, Math.min(end, a + pager.size * 60000)));
    return out;
  };
  const fresh = (candles: Candle[], maxAge: number): Quote => {
    const last = candles[candles.length - 1];
    if (!last || now - last.t > maxAge) throw new Error('stale');
    return { price: last.c, candles };
  };
  try {
    if (fs.yahoo) return fresh((await yahooCandles(fs.yahoo, 60)).filter(c => c.t >= from), 25 * 60000);   // delayed market data
    if (fs.deribit && !spot) try { return fresh(await pages(deribitPager(fs, MIN)), 3 * 60000); } catch { /* try Coinbase */ }
    const candles = await pages(coinbasePager(fs, MIN));
    const t = await getJson(`https://api.exchange.coinbase.com/products/${fs.coinbase}/ticker`);
    if (!(+t.price > 0)) throw new Error('no price');
    return { price: +t.price, candles };
  } catch { throw new Refused(`No live price for ${fs.sym} right now. The market may be closed.`); }
}

/** Apply stops, targets and liquidations to every open trade. A market with no price is left as it is. */
export async function settleAll(w: JcWallet): Promise<{ wallet: JcWallet; prices: Record<string, number> }> {
  const prices: Record<string, number> = {};   // by priceKey
  for (const key of [...new Set(w.positions.map(p => priceKey(p.sym, p.spot)))]) {
    const mine = w.positions.filter(p => priceKey(p.sym, p.spot) === key), { sym, spot } = mine[0];
    const fs = jcMarket(sym); if (!fs) continue;
    try {
      const q = await quoteSince(fs, Math.min(...mine.map(p => p.from)), spot);
      prices[key] = q.price; w = settle(w, sym, !!spot, q.candles, q.price, Date.now());
    } catch (e) { if (!(e instanceof Refused)) throw e; }
  }
  return { wallet: w, prices };
}
