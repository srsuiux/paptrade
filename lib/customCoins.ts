import { kvSet } from '@/lib/localdb';
import { FUT_SYMS, type FutSym } from './config';

const KEY = 'papertrader.custom.v1';
const CB = 'https://api.exchange.coinbase.com';
const COLORS = ['#e0b84a', '#19d3a2', '#8e9bff', '#d98a5b', '#5bb5e0', '#c792ea', '#9ab0c6'];

/** "doge", "DOGE-USD" and "dogeusd" all mean DOGE-USD. Only USD pairs: the practice balance is in dollars. */
export function parseSymbol(raw: string): string | null {
  let s = raw.trim().toUpperCase().replace(/[\s/_]/g, '');
  s = s.replace(/-?USD$/, '');
  return /^[A-Z0-9]{1,12}$/.test(s) ? s : null;
}

const decimals = (inc: string) => { const n = Number(inc); return n > 0 && n < 1 ? Math.min(10, Math.max(0, Math.round(-Math.log10(n)))) : 0; };

async function get(path: string) {
  const r = await fetch(CB + path, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Coinbase answered ' + r.status);
  return r.json();
}

export type Checked = { ok: true; coin: FutSym } | { ok: false; error: string };

/** Ask Coinbase whether BASE-USD exists and is open for trading, then build the market from what it returns. */
export async function validateCoin(raw: string): Promise<Checked> {
  const base = parseSymbol(raw);
  if (!base) return { ok: false, error: 'Use letters and numbers only, for example DOGE.' };
  if (FUT_SYMS.some(f => f.sym === base)) return { ok: false, error: `${base} is already on your watchlist.` };
  try {
    const id = `${base}-USD`;
    const p = await get(`/products/${id}`);
    if (!p) return { ok: false, error: `Coinbase has no ${id} market.` };
    if (p.status !== 'online' || p.trading_disabled) return { ok: false, error: `${id} is not trading on Coinbase right now.` };
    const t = await get(`/products/${id}/ticker`);
    const price = Number(t?.price);
    if (!(price > 0)) return { ok: false, error: `Coinbase has no price for ${id} yet.` };
    const cur = await get(`/currencies/${base}`).catch(() => null);
    const dec = decimals(p.quote_increment), qtyDec = decimals(p.base_increment);
    return { ok: true, coin: {
      sym: base, name: cur?.name || base, dec, qtyDec: Math.min(qtyDec, 8), deribit: '', linear: true, coinbase: id,
      demoBase: price, color: COLORS[base.length % COLORS.length], cat: 'Crypto', custom: true,
    } };
  } catch { return { ok: false, error: 'Could not reach Coinbase. Check your connection and try again.' }; }
}

export type StockHit = { symbol: string; name: string; exchange: string };
export const stockMatches = async (q: string): Promise<StockHit[]> => { try { const r = await fetch('/api/stocks?q=' + encodeURIComponent(q)); return r.ok ? await r.json() : []; } catch { return []; } };

/** Ask Yahoo (through our own route) whether the ticker is a real US stock or ETF. */
export async function validateStock(raw: string): Promise<Checked> {
  const sym = raw.trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,10}$/.test(sym)) return { ok: false, error: 'Use a ticker such as AAPL.' };
  if (FUT_SYMS.some(f => f.sym === sym)) return { ok: false, error: `${sym} is already on your watchlist.` };
  try {
    const r = await fetch('/api/stocks?check=' + encodeURIComponent(sym)), d = await r.json();
    if (!r.ok) return { ok: false, error: d.error ?? `No stock found for ${sym}.` };
    return { ok: true, coin: {
      sym, name: d.name, dec: 2, qtyDec: 3, deribit: '', linear: true, coinbase: '', demoBase: d.price,
      color: COLORS[sym.length % COLORS.length], cat: 'Stocks', yahoo: sym, custom: true,
    } };
  } catch { return { ok: false, error: 'Could not check the ticker. Check your connection and try again.' }; }
}

const listeners = new Set<() => void>();
export const customCoins = () => FUT_SYMS.filter(f => f.custom);
export const onCustomChange = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const save = () => { try { kvSet(KEY, JSON.stringify(customCoins())); } catch { /* ignore */ } listeners.forEach(f => f()); };

export function addCoin(c: FutSym) { if (!FUT_SYMS.some(f => f.sym === c.sym)) { FUT_SYMS.push(c); save(); } }
export function removeCoin(sym: string) { const i = FUT_SYMS.findIndex(f => f.sym === sym && f.custom); if (i >= 0) { FUT_SYMS.splice(i, 1); save(); } }

// Put saved coins back before anything reads the list (browser only)
if (typeof window !== 'undefined') {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (Array.isArray(raw)) for (const c of raw) {
      // a stock you added keeps its ticker even where a built-in coin now shares it: its trades are in that stock
      const clash = FUT_SYMS.findIndex(f => f.sym === c?.sym);
      if (clash >= 0 && c.cat === 'Stocks' && FUT_SYMS[clash].extra) FUT_SYMS.splice(clash, 1);
      if (c && typeof c.sym === 'string' && /^[A-Z0-9.\-]{1,12}$/.test(c.sym) && !FUT_SYMS.some(f => f.sym === c.sym)) FUT_SYMS.push(c.cat === 'Stocks' && typeof c.yahoo === 'string' ? { ...c, deribit: '', coinbase: '', cat: 'Stocks', custom: true } : { ...c, deribit: '', cat: 'Crypto', custom: true });
    }
  } catch { /* ignore */ }
}

/** Price and 24h change for the coins Yahoo is not asked about: one Coinbase request covers all of them. */
let stats: { at: number; data: Promise<Record<string, any>> } | null = null;
export async function coinQuotes(): Promise<Record<string, { price: number; prev: number }>> {
  if (!stats || Date.now() - stats.at > 30_000) stats = { at: Date.now(), data: get('/products/stats').then(d => d ?? {}).catch(() => { stats = null; return {}; }) };
  const all = await stats.data, out: Record<string, { price: number; prev: number }> = {};
  for (const f of FUT_SYMS) {
    const s = !f.yahoo && !f.deribit ? all[f.coinbase]?.stats_24hour : null;
    if (s && Number(s.last) > 0) out[f.coinbase] = { price: Number(s.last), prev: Number(s.open) || Number(s.last) };
  }
  return out;
}

let catalog: Promise<string[]> | null = null;
/** Every USD coin Coinbase is trading right now (fetched once, used to filter as you type). */
export function coinbaseCatalog(): Promise<string[]> {
  catalog ??= get('/products').then((l: any[]) => (l ?? []).filter(p => p.quote_currency === 'USD' && p.status === 'online' && !p.trading_disabled).map(p => String(p.base_currency)).sort())
    .catch(() => { catalog = null; return []; });
  return catalog;
}
