// A chart opened in its own browser tab. The address carries what to show; settings, drawings, alerts,
// the account and the candles are already shared through this browser's storage.
import { FUT_SYMS, TFS, type FutSym, type Tf } from './config';

/** How much is on screen: the number of candles, and the last one's time when scrolled back. */
export interface ChartView { bars: number; end: number | null }
export interface Popout { fs: FutSym; tf: Tf; view: ChartView | null }

export function popoutUrl(sym: string, tf: string, view?: ChartView | null): string {
  const q = new URLSearchParams({ chart: sym, tf });
  if (view) { q.set('bars', String(view.bars)); if (view.end != null) q.set('end', String(view.end)); }
  return `/practice-trade?${q}`;
}

/** Read the address back; null when this is not a chart tab, or it names a market or timeframe we don't have. */
export function readPopout(search: string): Popout | null {
  const q = new URLSearchParams(search);
  const fs = FUT_SYMS.find(f => f.sym === q.get('chart')), tf = TFS.find(t => t.k === q.get('tf'));
  if (!fs || !tf) return null;
  const bars = Number(q.get('bars')), end = Number(q.get('end'));
  return { fs, tf, view: bars > 0 ? { bars, end: end > 0 ? end : null } : null };
}

// window.open (without "noopener") also copies this tab's own settings and layout into the new one
export const openChart = (sym: string, tf: string, view?: ChartView | null) => { window.open(popoutUrl(sym, tf, view), '_blank'); };
