'use client';
import { useState } from 'react';
import { SPOT_COINS } from '@/lib/config';
import { available, equity, holdingsValue } from '@/lib/engine';
import { fmt, sgn, stamp, usd } from '@/lib/format';
import { useAccount, useSpot } from '@/lib/hooks';
import type { SpotPrices } from '@/lib/spot';
import type { AccountStore } from '@/lib/store';

export default function Portfolio({ store, spot, onMove, onAdd, onTrade }: { store: AccountStore; spot: SpotPrices; onMove: () => void; onAdd: () => void; onTrade: (sym: string, side: 'buy' | 'sell') => void }) {
  const acct = useAccount(store);
  useSpot(spot);
  const [tab, setTab] = useState<'orders' | 'moves'>('orders');
  const hv = holdingsValue(acct, spot.prices), cost = Object.values(acct.holdings).reduce((s, h) => s + h.cost, 0), hp = hv - cost;
  const fut = equity(acct, store.last), net = fut + acct.invest + hv;
  const heldCoins = SPOT_COINS.filter(c => acct.holdings[c.sym]);
  return (
    <div id="portfolio">
      <div className="pf-head">
        <div><h2>Investment portfolio</h2><div className="muted">Buy coins at the live market price and hold them. No leverage, no TP/SL. Sell any time.</div></div>
        <span className="pill">{spot.source === 'live' ? 'LIVE PRICES' : spot.source === 'demo' ? 'SIMULATED PRICES' : 'CONNECTING…'}</span>
      </div>

      <div className="cards">
        <div className="sc"><label>Net worth</label><b>{usd(net)}</b><small>futures + investments</small></div>
        <div className="sc"><label>Futures wallet</label><b>{usd(fut)}</b><small>{usd(available(acct))} free to move</small><button className="mini accent" onClick={onAdd}>＋ Add paper money</button></div>
        <div className="sc hl"><label>Moved / Investment balance</label><b>{usd(acct.invest)}</b><button className="mini accent" onClick={onMove}>⇄ Move money</button></div>
        <div className="sc"><label>Holdings value</label><b>{usd(hv)}</b><small className={hp >= 0 ? 'up' : 'dn'}>{Object.keys(acct.holdings).length ? `${sgn(hp)} (${cost ? ((hp / cost) * 100).toFixed(2) : '0.00'}%)` : 'nothing bought yet'}</small></div>
      </div>

      {acct.invest < 1 && !heldCoins.length && (
        <div className="empty-cta"><b>Start here:</b> your investment balance is $0. Move some money from your futures wallet first, then buy a coin.
          <button className="primary" style={{ width: 'auto', marginTop: 0, marginLeft: 12 }} onClick={onMove}>⇄ Move money</button></div>
      )}

      <div className="panel">
        <div className="ph"><b>Assets</b><span className="muted">Buy more any time. Sell part or all. Needs balance in the investment wallet.</span></div>
        <table>
          <thead><tr><th>Coin</th><th>Price</th><th>You hold</th><th>Value</th><th>Avg cost</th><th>P&amp;L</th><th></th></tr></thead>
          <tbody>
            {SPOT_COINS.map(c => {
              const h = acct.holdings[c.sym], px = spot.prices[c.sym], val = h && px ? h.qty * px : 0, pnl = h ? val - h.cost : 0;
              return (
                <tr key={c.sym} className={h ? 'held' : ''}>
                  <td><b>{c.sym}</b> <span className="muted">{c.name}</span></td>
                  <td>{px ? '$' + fmt(px, c.dec) : '—'}</td>
                  <td>{h ? h.qty.toFixed(c.qtyDec) : '—'}</td>
                  <td>{h ? usd(val) : '—'}</td>
                  <td>{h ? '$' + fmt(h.cost / h.qty, c.dec) : '—'}</td>
                  <td className={pnl >= 0 ? 'up' : 'dn'}>{h ? `${sgn(pnl)} (${((pnl / h.cost) * 100).toFixed(1)}%)` : ''}</td>
                  <td className="act"><button className="mini buy" onClick={() => onTrade(c.sym, 'buy')}>Buy</button>{h && <button className="mini sell" onClick={() => onTrade(c.sym, 'sell')}>Sell</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="panel">
        <div className="tabs"><button className={'tab' + (tab === 'orders' ? ' on' : '')} onClick={() => setTab('orders')}>Orders <b>{acct.orders.length}</b></button>
          <button className={'tab' + (tab === 'moves' ? ' on' : '')} onClick={() => setTab('moves')}>Money moves <b>{acct.transfers.length}</b></button></div>
        {tab === 'orders' ? (acct.orders.length ? (
          <table><thead><tr><th>Time</th><th>Side</th><th>Coin</th><th>Qty</th><th>Price</th><th>Total</th><th>Fee</th><th>P&amp;L</th></tr></thead>
            <tbody>{acct.orders.map(o => <tr key={o.id + '-' + o.ts}><td>{stamp(o.ts)}</td><td className={o.side === 'buy' ? 'up' : 'dn'}><b>{o.side.toUpperCase()}</b></td><td>{o.sym}</td><td>{o.qty.toFixed(6)}</td><td>${fmt(o.price, 4)}</td><td>{usd(o.usd)}</td><td>{usd(o.fee, 3)}</td><td className={(o.pnl ?? 0) >= 0 ? 'up' : 'dn'}>{o.pnl == null ? '—' : sgn(o.pnl)}</td></tr>)}</tbody></table>
        ) : <div className="empty">No orders yet.</div>) : (acct.transfers.length ? (
          <table><thead><tr><th>Time</th><th>Direction</th><th>Amount</th></tr></thead>
            <tbody>{acct.transfers.map(t => <tr key={t.id + '-' + t.ts}><td>{stamp(t.ts)}</td><td>{t.dir === 'toInvest' ? 'Futures → Investment' : 'Investment → Futures'}</td><td>{usd(t.amount)}</td></tr>)}</tbody></table>
        ) : <div className="empty">No transfers yet.</div>)}
      </div>
    </div>
  );
}
