'use client';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, ChartCandlestick, Plus, Target } from 'lucide-react';
import { START, futOf } from '@/lib/config';
import { equity, upnl } from '@/lib/engine';
import { fmt, sgn, usd } from '@/lib/format';
import { assetUrl } from '@/lib/popout';
import { quoteKey } from '@/lib/quotes';
import { useDash } from './DashShell';
import HeatMap from './HeatMap';
import { MarketRow, Movers, PriceNote, arrow, movers, tone } from './markets';
import { Bone, RowBones } from './Skeleton';

/** The home screen: the account, its trading result and a glance at the markets. No orders are placed
 *  here: each market opens its chart at its own address, and trading happens there. */
export default function HomeView() {
  const { store, acct, quotes, rows, loading, addFunds } = useDash();
  const { moved, gainers, losers } = movers(rows);
  const top = gainers.slice(0, 5), bottom = losers.slice(0, 5);
  const ups = moved.filter(r => r.pct! >= 0).length, downs = moved.length - ups;

  const openRows = acct.positions.map(p => {
    const f = futOf(p.sym), now = store.last[p.sym] ?? quotes[quoteKey(f)]?.price ?? null;
    return { p, f, now, pnl: now == null ? null : upnl(p, now) };
  });
  const openPnl = openRows.every(r => r.pnl != null) ? openRows.reduce((s, r) => s + r.pnl!, 0) : null;
  const calls = acct.predictions ?? [];
  const riding = calls.reduce((s, c) => s + (c.result ? 0 : c.stake), 0);   // out of the wallet until it settles, not lost
  const gained = acct.wallet + riding - START - (acct.deposits ?? 0);
  // trading result so far: every closed trade and settled prediction, plus what open trades are showing
  const change = acct.history.reduce((s, h) => s + h.net, 0) + calls.reduce((s, c) => s + (c.result ? c.pnl! : 0), 0) + (openPnl ?? 0);

  return (
    <div className="dbody">
      <main className="dashmain">
        <section className="balcard" aria-label="Your account">
          <span>Portfolio practice balance</span>
          <b>{usd(equity(acct, store.last))}</b>
          <em className={tone(Math.abs(change) < 0.005 ? null : change)}>{Math.abs(change) >= 0.005 && arrow(change)}{sgn(change)} <small>trading P&L</small></em>
        </section>

        <div className="tiles">
          <div className="tile"><span>Open P&L</span><b className={openRows.length ? tone(openPnl) : ''}>{!openRows.length ? usd(0) : openPnl == null ? '—' : sgn(openPnl)}</b><small>{sgn(gained)} closed so far</small></div>
          <div className="tile"><span>Win rate</span><b>{acct.trades ? `${Math.round((acct.wins / acct.trades) * 100)}%` : '—'}</b><small>{acct.trades ? `${acct.wins} of ${acct.trades} closed trades` : 'No closed trades yet'}</small></div>
          <div className="tile">
            <span>Markets today</span>
            <b>{loading ? <Bone w={90} h={24} /> : moved.length ? <><em className="up"><ArrowUpRight aria-label="up" />{ups}</em> <em className="dn"><ArrowDownRight aria-label="down" />{downs}</em></> : '—'}</b>
            <div className="breadth" role="img" aria-label={`${ups} markets up, ${downs} down`}><i className="up" style={{ flexGrow: ups }} /><i className="dn" style={{ flexGrow: downs }} /></div>
          </div>
        </div>

        {openRows.length > 0 && <section className="panel dashopen" aria-label="Open trades">
          <h2>Open trades</h2>
          {openRows.map(({ p, f, now, pnl }) => (
            <Link key={p.id} href={assetUrl(p.sym)}>
              <b>{p.sym} <span className={p.side === 'long' ? 'up' : 'dn'}>{p.side.toUpperCase()} {p.lev}x</span></b>
              <span><small>Entry</small> {fmt(p.entry, f.dec)}</span>
              <span><small>Now</small> {fmt(now, f.dec)}</span>
              <span><small>Stop</small> {fmt(p.sl, f.dec)}</span>
              <span><small>Target</small> {fmt(p.tp, f.dec)}</span>
              <b className={tone(pnl)}>{pnl == null ? '—' : sgn(pnl)}</b>
            </Link>
          ))}
        </section>}

        {!loading && <HeatMap rows={rows} />}

        <section className="wl wlhome" aria-label="Watchlist">
          <div className="dashfilter"><h2>Watchlist</h2><Link href="/watchlist" className="seeall">See all</Link></div>
          {loading ? <RowBones n={5} /> : <div>{rows.slice(0, 5).map(r => <MarketRow key={r.f.sym} row={r} />)}</div>}
          <PriceNote />
        </section>
      </main>

      <aside className="drail">
        <div className="actions">
          <button onClick={addFunds}><i><Plus /></i>Add practice balance</button>
          <Link href={assetUrl('BTC', '1m')}><i><ChartCandlestick /></i>Open the chart</Link>
          <Link href="/predict"><i><Target /></i>Make a prediction</Link>
        </div>
        <div className="railmovers">
          {loading ? <><Bone h={190} r={18} /><Bone h={190} r={18} /></> : <>
            <Movers title="Top gainers" up rows={top} />
            <Movers title="Top losers" up={false} rows={bottom} />
          </>}
          <Link href="/movers" className="seeall">See all movers</Link>
        </div>
      </aside>
    </div>
  );
}
