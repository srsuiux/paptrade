'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { futOf } from '@/lib/config';
import { upnl } from '@/lib/engine';
import { fmt, sgn, stamp, usd } from '@/lib/format';
import { exportLogCsv } from '@/lib/logCsv';
import { assetUrl } from '@/lib/popout';
import { quoteKey } from '@/lib/quotes';
import type { LogCat } from '@/lib/types';
import { useDash } from './DashShell';
import { tone } from './markets';

type Tab = 'open' | 'history' | 'log';
const CATS = ['all', 'trade', 'order', 'money', 'alert'] as const;

/** Open trades, closed trades and the log. For looking only: trades are placed and closed on the chart. */
export default function TradesView() {
  const { store, acct, quotes } = useDash();
  const [tab, setTab] = useState<Tab>('open');
  const [cat, setCat] = useState<'all' | LogCat>('all');
  const open = acct.positions.map(p => {
    const f = futOf(p.sym), now = store.last[p.sym] ?? quotes[quoteKey(f)]?.price ?? null;
    return { p, f, now, pnl: now == null ? null : upnl(p, now) };
  });
  const logs = cat === 'all' ? acct.log : acct.log.filter(l => l.cat === cat);
  const tabs: [Tab, string, number][] = [['open', 'Open trades', open.length], ['history', 'History', acct.history.length], ['log', 'Log', acct.log.length]];

  return (
    <main className="dashmain page">
      <div className="dashfilter">
        <div className="dchips" role="group" aria-label="Show">
          {tabs.map(([k, label, n]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{label} · {n}</button>)}
        </div>
        {tab === 'log' && <button className="mini" disabled={!acct.log.length} onClick={() => exportLogCsv(acct.log)}><Download />Export CSV</button>}
      </div>
      {tab === 'log' && <div className="dchips sub" role="group" aria-label="Log type">
        {CATS.map(c => <button key={c} className={cat === c ? 'on' : ''} aria-pressed={cat === c} onClick={() => setCat(c)}>{c[0].toUpperCase() + c.slice(1)}</button>)}
      </div>}

      <section className="panel dtable" aria-label={tabs.find(t => t[0] === tab)![1]}>
        {tab === 'open' ? (open.length ? (
          <table>
            <thead><tr><th>Market</th><th>Side</th><th>Size</th><th>Entry</th><th>Now</th><th>Stop</th><th>Target</th><th>Liq.</th><th>Margin</th><th>P&amp;L</th><th /></tr></thead>
            <tbody>{open.map(({ p, f, now, pnl }) => (
              <tr key={p.id}>
                <td><b>{p.sym}</b></td><td className={p.side}><b>{p.side.toUpperCase()} {p.lev}x</b></td><td>{p.size.toFixed(f.qtyDec)}</td>
                <td>{fmt(p.entry, f.dec)}</td><td>{fmt(now, f.dec)}</td><td>{fmt(p.sl, f.dec)}</td><td>{fmt(p.tp, f.dec)}</td><td>{fmt(p.liq, f.dec)}</td><td>{usd(p.margin)}</td>
                <td className={tone(pnl)}>{pnl == null ? '—' : sgn(pnl)}</td>
                <td><Link href={assetUrl(p.sym)} className="seeall">Open chart</Link></td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p className="dashnote">No open trades. Place one from the chart.</p>)
        : tab === 'history' ? (acct.history.length ? (
          <table>
            <thead><tr><th>Closed</th><th>Market</th><th>Side</th><th>Size</th><th>Entry</th><th>Exit</th><th>Net P&amp;L</th><th>Reason</th></tr></thead>
            <tbody>{acct.history.map(h => {
              const f = futOf(h.sym);
              return <tr key={h.id + '-' + h.ts}><td>{stamp(h.ts)}</td><td><b>{h.sym}</b></td><td className={h.side}><b>{h.side.toUpperCase()} {h.lev}x</b></td><td>{h.size.toFixed(f.qtyDec)}</td><td>{fmt(h.entry, f.dec)}</td><td>{fmt(h.exit, f.dec)}</td><td className={tone(h.net)}>{sgn(h.net)}</td><td>{h.reason}{h.total != null && <small> · whole trade {sgn(h.total)}</small>}</td></tr>;
            })}</tbody>
          </table>
        ) : <p className="dashnote">No closed trades yet.</p>)
        : logs.length ? (
          <table className="logs">
            <thead><tr><th>Time</th><th>Type</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>{logs.map(l => <tr key={l.id}><td>{stamp(l.ts)}</td><td><span className={'badge ' + l.cat}>{l.cat}</span></td><td><b>{l.text}</b></td><td>{l.details ?? ''}</td></tr>)}</tbody>
          </table>
        ) : <p className="dashnote">Nothing logged here yet.</p>}
      </section>
    </main>
  );
}
