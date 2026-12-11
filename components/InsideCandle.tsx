'use client';
import { useEffect, useState } from 'react';
import { fmt, pad2 } from '@/lib/format';
import type { MarketFeed } from '@/lib/market';
import { candleTrades, footprint, groupBook, orderBook, stepFor, type Book, type Trade, type Venue } from '@/lib/tape';

const qty = (v: number) => (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v >= 10 ? v.toFixed(1) : v.toFixed(3));
const clock = (t: number) => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

/** Everything that traded inside the candle starting at `t`; live while that candle is still forming. */
export default function InsideCandle({ feed, t, onClose }: { feed: MarketFeed; t: number; onClose: () => void }) {
  const fs = feed.fs, ms = feed.tf.sec * 1000, end = t + ms;
  const venue: Venue = feed.srcName.startsWith('Coinbase') ? 'coinbase' : 'deribit';
  const [trades, setTrades] = useState<Trade[] | null>(null), [book, setBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(0), [partial, setPartial] = useState(false), [error, setError] = useState('');

  useEffect(() => {
    let alive = true, timer: ReturnType<typeof setTimeout> | undefined, lastId = 0, all: Trade[] = [];
    setTrades(null); setBook(null); setLoading(0); setPartial(false); setError('');
    const pass = async () => {
      try {
        const forming = Date.now() < end;
        const got = await candleTrades(venue, fs, t, end, lastId, () => alive, n => { if (alive && !lastId) setLoading(n); });
        if (!alive) return;
        all = all.concat(got.trades); for (const x of got.trades) lastId = Math.max(lastId, x.id);
        setTrades(all); if (got.partial) setPartial(true);
        if (forming) { const b = await orderBook(venue, fs); if (alive) setBook(b); } else setBook(null);
        setError('');
        if (forming && alive) timer = setTimeout(pass, 5000);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : 'failed');
        timer = setTimeout(pass, 8000);
      }
    };
    void pass();
    return () => { alive = false; clearTimeout(timer); };
  }, [venue, fs, t, end]);

  const live = Date.now() < end, f = trades ? footprint(trades) : null, price = feed.mkt.price ?? 0;
  const max = f ? Math.max(1e-9, ...f.levels.map(l => Math.max(l.buy, l.sell))) : 1;
  const depth = book ? groupBook(book, f && f.count ? f.step : stepFor(price * 0.002, 18, price)) : null;
  const bookMax = depth ? Math.max(1e-9, ...[...depth.asks, ...depth.bids].map(r => r.size)) : 1;

  return (
    <aside id="inside">
      <div className="ihd"><b>Inside candle · {feed.tf.k} · {clock(t)}–{clock(end)}</b>{live && <i>LIVE</i>}<button className="ghost" onClick={onClose} aria-label="Close inside candle view">✕</button></div>
      <div className="ibody">
        {error && <div className="note dn">Could not load: {error}. Retrying…</div>}
        {!f && !error && <div className="note">Loading trades… {loading ? loading.toLocaleString() : ''}</div>}
        {f && <>
          <div className="istats">
            <div><span>Bought</span><b className="up">{qty(f.buy)}</b></div>
            <div><span>Sold</span><b className="dn">{qty(f.sell)}</b></div>
            <div><span>Bought − sold</span><b className={f.delta >= 0 ? 'up' : 'dn'}>{f.delta >= 0 ? '+' : '−'}{qty(Math.abs(f.delta))}</b></div>
            <div><span>Trades</span><b>{f.count.toLocaleString()}</b></div>
            <div><span>Average price</span><b>{f.count ? fmt(f.vwap, fs.dec) : '—'}</b></div>
            <div><span>Biggest trade</span><b className={f.big ? (f.big.buy ? 'up' : 'dn') : ''}>{f.big ? qty(f.big.size) : '—'}</b></div>
          </div>
          {partial && <div className="note dn">Too many trades to load them all: this shows the latest part of the candle only.</div>}
          {!f.count && <div className="note">No trades returned for this candle. Older candles may no longer be available.</div>}
          {f.count > 0 && <>
            <div className="ihead"><span>Sold ({fs.sym})</span><span>Price</span><span>Bought ({fs.sym})</span></div>
            {f.levels.map(l => (
              <div key={l.price} className="irow2">
                <span className="s"><i style={{ width: (l.sell / max) * 100 + '%' }} /><em>{qty(l.sell)}</em></span>
                <span className="p">{fmt(l.price, fs.dec)}</span>
                <span className="b"><i style={{ width: (l.buy / max) * 100 + '%' }} /><em>{qty(l.buy)}</em></span>
              </div>))}
          </>}
        </>}
        {depth && <>
          <h4>Waiting orders right now</h4>
          <div className="ihead"><span>Bids ({fs.sym})</span><span>Price</span><span>Asks ({fs.sym})</span></div>
          {depth.asks.map(r => <div key={'a' + r.price} className="irow2"><span className="s" /><span className="p">{fmt(r.price, fs.dec)}</span><span className="s ask"><i style={{ width: (r.size / bookMax) * 100 + '%' }} /><em>{qty(r.size)}</em></span></div>)}
          <div className="imid">{fmt(price, fs.dec)}</div>
          {depth.bids.map(r => <div key={'b' + r.price} className="irow2"><span className="b bid"><i style={{ width: (r.size / bookMax) * 100 + '%' }} /><em>{qty(r.size)}</em></span><span className="p">{fmt(r.price, fs.dec)}</span><span className="b" /></div>)}
        </>}
        <div className="note">From {venue === 'coinbase' ? 'Coinbase spot' : 'Deribit perpetual'}. “Bought” paid the ask, “sold” hit a bid. {live ? 'Waiting orders can be cancelled at any moment.' : 'Waiting bids and asks are not kept by the exchange, so only the forming candle shows them.'}</div>
      </div>
    </aside>
  );
}
