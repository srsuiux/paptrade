// Candles kept between visits, in their own IndexedDB database. It only holds public price data, so it is
// not part of an account or its backup, and losing it just means loading the history again.
import type { Candle } from './types';

const DB = 'paptrade.candles', STORE = 'series';
export const KEEP = 30000;   // most candles kept per market and timeframe (about 3 weeks of 1m)

let opening: Promise<IDBDatabase> | null = null;
function open() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = null; reject(r.error); };
  }));
}

export async function readCandles(key: string): Promise<Candle[]> {
  try {
    const db = await open();
    return await new Promise<Candle[]>((resolve, reject) => {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve(Array.isArray(r.result) ? r.result : []);
      r.onerror = () => reject(r.error);
    });
  } catch { return []; }   // private windows may refuse storage
}

export async function writeCandles(key: string, cs: Candle[]) {
  try { (await open()).transaction(STORE, 'readwrite').objectStore(STORE).put(cs.slice(-KEEP), key); } catch { /* storage full or refused */ }
}

/** Put saved candles in front of fresh ones. Only when they overlap, so the chart never has a silent hole. */
export function joinOlder(saved: Candle[], fresh: Candle[]): Candle[] {
  if (!saved.length || !fresh.length) return fresh;
  const first = fresh[0].t;
  if (saved[saved.length - 1].t < first || saved[0].t >= first) return fresh;
  return saved.filter(c => c.t < first).concat(fresh);
}
