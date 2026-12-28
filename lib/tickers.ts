// Live prices for many Coinbase coins over one socket. The big coins and everything from Yahoo have their own sources.
import { FUT_SYMS } from './config';

/** Coins priced by this socket: those Coinbase is the only source for. */
export const tickerCoins = () => FUT_SYMS.filter(f => !f.yahoo && !f.deribit);

/** Calls back with every trade price until the returned function is called. Reconnects by itself. */
export function watchTickers(onPrice: (sym: string, price: number) => void, onLost: () => void = () => {}): () => void {
  let ws: WebSocket | null = null, gone = false, timer: ReturnType<typeof setTimeout> | undefined;
  const connect = () => {
    const ids = new Map(tickerCoins().map(f => [f.coinbase, f.sym]));
    ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
    ws.onopen = () => ws?.send(JSON.stringify({ type: 'subscribe', product_ids: [...ids.keys()], channels: ['ticker', 'heartbeat'] }));
    ws.onmessage = ev => {
      let m: any; try { m = JSON.parse(ev.data); } catch { return; }
      const sym = m.type === 'ticker' ? ids.get(m.product_id) : undefined, price = +m.price;
      if (sym && price > 0) onPrice(sym, price);
    };
    ws.onclose = () => { if (!gone) { onLost(); timer = setTimeout(connect, 3000); } };
    ws.onerror = () => {};
  };
  connect();
  return () => { gone = true; clearTimeout(timer); if (ws) { ws.onclose = null; ws.onmessage = null; ws.close(); } };
}
