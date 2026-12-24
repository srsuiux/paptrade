// Addresses. Each asset has its own, /practice-trade/btc, so it survives a reload and can be shared.
// A chart in its own tab adds ?tf=…; settings, drawings, alerts, the account and the candles are
// already shared through this browser's storage.
import { FUT_SYMS, TFS, type FutSym, type Tf } from './config';

/** How much is on screen: the number of candles, and the last one's time when scrolled back. */
export interface ChartView { bars: number; end: number | null }
export interface Popout { tf: Tf; view: ChartView | null }
/** `sym` is what the address asks for (it may be a market this browser has not added yet). */
export interface Address { sym: string | null; stock: boolean; popout: Popout | null }

/** A ticker as it may appear in an address. */
export const ASSET_RE = /^[A-Za-z0-9.\-]{1,12}$/;

export function assetUrl(sym: string, tf?: string, view?: ChartView | null): string {
  const q = new URLSearchParams(), fs = FUT_SYMS.find(f => f.sym === sym);
  if (fs?.custom && fs.yahoo) q.set('type', 'stock');   // an added stock, so it is not mistaken for a coin of the same name
  if (tf) q.set('tf', tf);
  if (view) { q.set('bars', String(view.bars)); if (view.end != null) q.set('end', String(view.end)); }
  return `/practice-trade/${sym.toLowerCase()}${q.size ? `?${q}` : ''}`;
}

export function readAddress(pathname: string, search: string): Address {
  const q = new URLSearchParams(search);
  const raw = pathname.split('/')[2] || q.get('chart') || '';   // ?chart= is the older form of a chart tab's address
  const tf = TFS.find(t => t.k === q.get('tf')), bars = Number(q.get('bars')), end = Number(q.get('end'));
  return {
    sym: ASSET_RE.test(raw) ? raw.toUpperCase() : null,
    stock: q.get('type') === 'stock',
    popout: tf ? { tf, view: bars > 0 ? { bars, end: end > 0 ? end : null } : null } : null,
  };
}

/** The market an address names, if this browser already has it. */
export const marketOf = (sym: string): FutSym | undefined => FUT_SYMS.find(f => f.sym === sym);

// window.open (without "noopener") also copies this tab's own settings and layout into the new one
export const openChart = (sym: string, tf: string, view?: ChartView | null) => { window.open(assetUrl(sym, tf, view), '_blank'); };
