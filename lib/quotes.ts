// Last price and previous close for every market at once, for the watchlist and the dashboard.
import { FUT_SYMS, type FutSym } from './config';
import { coinQuotes } from './customCoins';

export type Quote = { price: number; prev: number; spark?: number[] };   // spark: today's closes, for the Yahoo markets
/** The key a market's quote is filed under (crypto rows borrow Yahoo's BTC-USD style names). */
export const quoteKey = (f: FutSym) => f.yahoo ?? f.coinbase;

export async function fetchQuotes(): Promise<Record<string, Quote>> {
  const r = await fetch('/api/quotes?symbols=' + encodeURIComponent(FUT_SYMS.filter(f => f.yahoo || f.deribit).map(quoteKey).join(',')));
  return { ...(await r.json()), ...(await coinQuotes()) };   // the other coins are asked from Coinbase directly
}
