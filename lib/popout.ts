// Addresses. Each asset and timeframe has its own, /practice-trade/btc/15m, so it survives a reload and can be shared.
// A chart in its own tab adds ?tab=1; settings, drawings, alerts, the account and the candles are
// already shared through this browser's storage.
import { FUT_SYMS, TFS, tradable, type FutSym, type Tf } from './config';

/** How much is on screen: the number of candles, and the last one's time when scrolled back. */
export interface ChartView { bars: number; end: number | null }
export interface Popout { view: ChartView | null }
/** `sym` is what the address asks for (it may be a market this browser has not added yet). */
export interface Address { sym: string | null; stock: boolean; tf: Tf | null; popout: Popout | null }

/** A ticker as it may appear in an address. */
export const ASSET_RE = /^[A-Za-z0-9.\-]{1,12}$/;

/** The timeframe written in an address, in either case. */
export const tfOf = (k: string | null | undefined): Tf | undefined => TFS.find(t => t.k.toLowerCase() === k?.toLowerCase());

/** `tab` marks a chart opened in its own tab. */
export function assetUrl(sym: string, tf?: string, tab = false, view?: ChartView | null): string {
  const q = new URLSearchParams(), fs = FUT_SYMS.find(f => f.sym === sym);
  if (fs?.custom && fs.yahoo) q.set('type', 'stock');   // an added stock, so it is not mistaken for a coin of the same name
  if (tab) q.set('tab', '1');
  if (view) { q.set('bars', String(view.bars)); if (view.end != null) q.set('end', String(view.end)); }
  return `/practice-trade/${sym.toLowerCase()}${tf ? `/${tf.toLowerCase()}` : ''}${q.size ? `?${q}` : ''}`;
}

/** Where a market's row leads: its chart if it can be traded, otherwise a prediction on it. */
export const marketHref = (f: FutSym) => (tradable(f) ? assetUrl(f.sym) : `/predict?sym=${encodeURIComponent(f.sym)}`);

export function readAddress(pathname: string, search: string): Address {
  const q = new URLSearchParams(search);
  const [, , asset, frame] = pathname.split('/');
  const raw = asset || q.get('chart') || '';   // ?chart= and ?tf= are the older form of a chart tab's address
  const tf = tfOf(frame ?? q.get('tf')), tab = q.has('tab') || q.has('tf');
  const bars = Number(q.get('bars')), end = Number(q.get('end'));
  return {
    sym: ASSET_RE.test(raw) ? raw.toUpperCase() : null,
    stock: q.get('type') === 'stock',
    tf: tf ?? null,
    popout: tab ? { view: bars > 0 ? { bars, end: end > 0 ? end : null } : null } : null,
  };
}

/** Where a visitor who came from a shared link goes once signed in. */
export function afterSignIn(asset: unknown, frame: unknown): string {
  if (typeof asset !== 'string' || !ASSET_RE.test(asset)) return '/practice-trade';
  const tf = typeof frame === 'string' ? tfOf(frame) : undefined;
  return `/practice-trade/${asset.toLowerCase()}${tf ? `/${tf.k.toLowerCase()}` : ''}`;
}

/** The market an address names, if this browser already has it. */
export const marketOf = (sym: string): FutSym | undefined => FUT_SYMS.find(f => f.sym === sym);

// window.open (without "noopener") also copies this tab's own settings and layout into the new one
export const openChart = (sym: string, tf: string, view?: ChartView | null) => { window.open(assetUrl(sym, tf, true, view), '_blank'); };
