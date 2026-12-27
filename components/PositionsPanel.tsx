'use client';
import { kvSet } from '@/lib/localdb';
import { useEffect, useState } from 'react';
import { futOf } from '@/lib/config';
import { upnl } from '@/lib/engine';
import { fmt, sgn, stamp, usd } from '@/lib/format';
import type { MarketFeed } from '@/lib/market';
import type { AccountStore } from '@/lib/store';
import type { Account, LogCat } from '@/lib/types';

const OPEN_KEY = 'papertrader.bottom.open';
type Tab = 'pos' | 'hist' | 'log';

export default function PositionsPanel({ store, feed, acct, onFocus }: { store: AccountStore; feed: MarketFeed; acct: Account; onFocus: (id: number) => void }) {
  const [tab, setTab] = useState<Tab>('pos');
  // docked as a slim bar until opened, so the chart gets the height
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(OPEN_KEY) === '1'); } catch { /* ignore */ } }, []);
  const show = (v: boolean) => { setOpen(v); try { kvSet(OPEN_KEY, v ? '1' : ''); } catch { /* ignore */ } };
  const pick = (t: Tab) => { if (open && t === tab) show(false); else { setTab(t); show(true); } };
  const tabCls = (t: Tab) => 'tab' + (open && tab === t ? ' on' : '');
  const [cat, setCat] = useState<'all' | LogCat>('all');
  const logs = cat === 'all' ? acct.log : acct.log.filter(l => l.cat === cat);
  const exportCsv = () => {
    const q = (x: string) => '"' + x.replace(/"/g, '""') + '"';
    const rows = ['time,type,symbol,action,details', ...acct.log.map(l => [new Date(l.ts).toISOString(), l.cat, l.sym ?? '', q(l.text), q(l.details ?? '')].join(','))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' })); a.download = 'trade-log.csv'; a.click();
  };
  const ps = acct.positions;
  const lastOf = (sym: string) => (sym === feed.fs.sym ? feed.mkt.price : store.last[sym]);
  const openPnl = ps.reduce((s, p) => { const l = lastOf(p.sym); return s + (l != null ? upnl(p, l) : 0); }, 0);
  return (
    <div id="bottom" className={open ? '' : 'min'}>
      <div className="tabs">
        <button className={tabCls('pos')} onClick={() => pick('pos')}>Positions <b>{ps.length}</b></button>
        <button className={tabCls('hist')} onClick={() => pick('hist')}>History</button>
        <button className={tabCls('log')} onClick={() => pick('log')}>Log <b>{acct.log.length}</b></button>
        <span className="grow" />
        {!open && ps.length > 0 && <span className={'openpnl ' + (openPnl >= 0 ? 'up' : 'dn')}>Open P&amp;L {sgn(openPnl)}</span>}
        {open && tab === 'log' && <>
          <div className="seg">{(['all', 'trade', 'order', 'money', 'alert'] as const).map(c => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c === 'all' ? 'All' : c[0].toUpperCase() + c.slice(1)}</button>)}</div>
          <button className="mini" disabled={!acct.log.length} onClick={exportCsv}>Export CSV</button>
        </>}
        {ps.length > 0 && !(open && tab === 'log') && <button className="mini" onClick={() => store.closeAll()}>Close all</button>}
        <button className="mini" aria-expanded={open} title={open ? 'Collapse panel' : 'Expand panel'} aria-label={open ? 'Collapse panel' : 'Expand panel'} onClick={() => show(!open)}>{open ? '▾' : '▴'}</button>
      </div>
      {open && <div className="tblwrap">
        {tab === 'log' ? (logs.length ? (
          <table className="logtbl">
            <thead><tr><th>Time</th><th>Type</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>{logs.map(l => <tr key={l.id}><td>{stamp(l.ts)}</td><td><span className={'badge ' + l.cat}>{l.cat}</span></td><td><b>{l.text}</b></td><td className="muted">{l.details ?? ''}</td></tr>)}</tbody>
          </table>
        ) : <div className="empty">Nothing logged yet. Every trade action (open, close, TP/SL move, money move, buy, sell, alert) shows up here.</div>)
        : tab === 'pos' ? (ps.length ? (
          <table>
            <thead><tr><th>Symbol</th><th>Side</th><th>Size</th><th>Entry</th><th>Last</th><th>Liq.</th><th>TP / SL</th><th>Margin</th><th>P&amp;L</th><th /></tr></thead>
            <tbody>{ps.map(p => {
              const f = futOf(p.sym), last = lastOf(p.sym), pnl = last != null ? upnl(p, last) : 0;
              return (
                <tr key={p.id}>
                  <td><button className="poslink" title={`Open the ${p.sym} chart on this trade`} onClick={() => onFocus(p.id)}>{p.sym}</button></td>
                  <td className={p.side}><b>{p.side.toUpperCase()} {p.lev}x</b></td>
                  <td>{p.size.toFixed(f.qtyDec)}</td><td>{fmt(p.entry, f.dec)}</td><td>{last != null ? fmt(last, f.dec) : '—'}</td>
                  <td className="dn">{fmt(p.liq, f.dec)}</td><td>{p.tp ? fmt(p.tp, f.dec) + ((p.tpPct ?? 100) < 100 ? ` (${p.tpPct}%)` : '') : '—'} / {p.sl ? fmt(p.sl, f.dec) : '—'}</td>
                  <td>{usd(p.margin)}</td>{last == null ? <td>—</td> : <td className={pnl >= 0 ? 'up' : 'dn'}>{sgn(pnl)} ({((pnl / p.margin) * 100).toFixed(1)}%){p.booked != null && <small className="muted"> booked {sgn(p.booked)}</small>}</td>}
                  <td><button className="mini" onClick={() => onFocus(p.id)}>{p.sym === feed.fs.sym ? 'Focus' : 'Open chart'}</button> {[25, 50, 75].map(n => <button key={n} className="mini" title={`Close ${n}% at market and keep the rest open`} onClick={() => store.closePart(p.id, n)}>{n}%</button>)} <button className="mini" onClick={() => store.close(p.id, 'Manual')}>Close</button></td>
                </tr>
              );
            })}</tbody>
          </table>
        ) : <div className="empty">No open positions. Pick a quick trade or set leverage and margin, then press Long or Short.</div>)
        : (acct.history.length ? (
          <table>
            <thead><tr><th>Closed</th><th>Symbol</th><th>Side</th><th>Size</th><th>Entry</th><th>Exit</th><th>Net P&amp;L</th><th>Reason</th></tr></thead>
            <tbody>{acct.history.map(h => {
              const f = futOf(h.sym);
              return <tr key={h.id + '-' + h.ts}><td>{stamp(h.ts)}</td><td><b>{h.sym}</b></td><td className={h.side}><b>{h.side.toUpperCase()} {h.lev}x</b></td><td>{h.size.toFixed(f.qtyDec)}</td><td>{fmt(h.entry, f.dec)}</td><td>{fmt(h.exit, f.dec)}</td><td className={h.net >= 0 ? 'up' : 'dn'}>{sgn(h.net)}</td><td>{h.reason}{h.total != null && <small className="muted"> · whole trade {sgn(h.total)}</small>}</td></tr>;
            })}</tbody>
          </table>
        ) : <div className="empty">No closed trades yet.</div>)}
      </div>}
    </div>
  );
}
