'use client';
// The /jc order bar. The wallet is kept and priced by the server (app/api/jc); this only shows it and sends orders.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { FEE, futOf, type FutSym } from '@/lib/config';
import { liqPrice, upnl } from '@/lib/engine';
import { fmt, sgn, usd } from '@/lib/format';
import { JC_MAX_LEV, describe, free, priceKey, type JcWallet } from '@/lib/jcWallet';
import type { Side } from '@/lib/types';

type State = JcWallet & { prices: Record<string, number> };
type Toast = (msg: string, kind?: 'good' | 'bad') => void;

export function useJcWallet(toast: Toast) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const seen = useRef<Set<number> | null>(null), version = useRef(0);

  const call = useCallback(async (body?: object) => {
    const v = body ? ++version.current : version.current;
    try {
      const r = await fetch('/api/jc', body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) { if (body) toast(d.error, 'bad'); else setError(d.error); return false; }
      if (v !== version.current) return true;   // an order was sent after this was asked for
      if (seen.current) for (const c of (d as State).history.filter(h => !seen.current!.has(h.id)).reverse()) toast(`${describe(c)} · ${sgn(c.net)}`, c.net > 0 ? 'good' : 'bad');
      seen.current = new Set((d as State).history.map(h => h.id));
      setState(d); setError('');
      return true;
    } catch { if (body) toast('The server did not answer. Check the trade list before trying again.', 'bad'); else setError('No connection to the wallet server.'); return false; }
  }, [toast]);

  useEffect(() => {
    let gone = false, timer: ReturnType<typeof setTimeout>;
    const poll = async () => { await call(); if (!gone) timer = setTimeout(poll, 3000); };
    poll();
    return () => { gone = true; clearTimeout(timer); };
  }, [call]);
  return { state, error, call };
}

interface Props { wallet: ReturnType<typeof useJcWallet>; fs: FutSym; price: number | null; live: boolean; spot: boolean }

export default function JcTrade({ wallet: { state, error, call }, fs, price, live, spot }: Props) {
  const [margin, setMargin] = useState('50'), [lev, setLev] = useState('10');
  const [tp, setTp] = useState(''), [sl, setSl] = useState('');
  const [busy, setBusy] = useState(false), [list, setList] = useState(false);
  useEffect(() => { setTp(''); setSl(''); }, [fs.sym]);

  if (!state) return <div className="jctrade" role="status">{error || 'Opening your wallet…'}</div>;
  const m = Number(margin), l = Number(lev), ok = m >= 1 && l >= 1 && l <= JC_MAX_LEV;
  const open = state.positions.reduce((s, p) => { const quoted = state.prices[priceKey(p.sym, p.spot)], x = p.sym === fs.sym && !!p.spot === spot ? price ?? quoted : quoted; return s + (x == null ? 0 : upnl(p, x)); }, 0);
  const send = async (side: Side) => {
    setBusy(true);
    if (await call({ action: 'open', sym: fs.sym, spot, side, margin: m, lev: l, tp: tp || null, sl: sl || null })) { setTp(''); setSl(''); }
    setBusy(false);
  };

  return (
    <div className="jctrade">
      <span className="jcbal" title="Practice money. It started at $1,000 and nothing can be added."><Lock size={13} aria-label="Locked" /><b>{usd(state.wallet + open)}</b><small>free {usd(free(state))}</small></span>
      <label>Margin $<input type="number" min={1} value={margin} onChange={e => setMargin(e.target.value)} /></label>
      <label>Leverage<input type="number" min={1} max={JC_MAX_LEV} value={lev} onChange={e => setLev(e.target.value)} />x</label>
      <label>TP<input type="number" placeholder="none" value={tp} onChange={e => setTp(e.target.value)} /></label>
      <label>SL<input type="number" placeholder="none" value={sl} onChange={e => setSl(e.target.value)} /></label>
      <button className="jcbuy l" disabled={!ok || !live || busy} onClick={() => send('long')}>Buy / Long</button>
      <button className="jcbuy s" disabled={!ok || !live || busy} onClick={() => send('short')}>Sell / Short</button>
      <span className="jcinfo">
        {error ? <b className="dn">{error}</b> : !live ? 'Waiting for live prices' : ok && price != null ? <>Size {usd(m * l)} · fee {usd(m * l * FEE)} · liq. long {fmt(liqPrice('long', price, l), fs.dec)} / short {fmt(liqPrice('short', price, l), fs.dec)}{fs.yahoo ? ' · delayed price' : ''}</> : `Margin $1 or more, leverage 1–${JC_MAX_LEV}x`}
      </span>
      <button className={'ghost' + (list ? ' act' : '')} aria-expanded={list} onClick={() => setList(v => !v)}>Trades ({state.positions.length})</button>
      {list && <div className="jclist">
        <h4>Open</h4>
        {state.positions.length ? <table><tbody>{state.positions.map(p => {
          const x = state.prices[priceKey(p.sym, p.spot)], pnl = x == null ? null : upnl(p, x);
          return <tr key={p.id}><td className={p.side}>{p.sym} {p.side.toUpperCase()} {p.lev}x</td><td>margin {usd(p.margin)}</td><td>entry {fmt(p.entry, futOf(p.sym).dec)}{p.spot ? ' spot' : ''}</td><td className={(pnl ?? 0) >= 0 ? 'up' : 'dn'}>{pnl == null ? '…' : sgn(pnl)}</td><td><button className="mini" onClick={() => call({ action: 'close', id: p.id })}>Close</button></td></tr>;
        })}</tbody></table> : <p>No open trades.</p>}
        <h4>Closed</h4>
        {state.history.length ? <table><tbody>{state.history.slice(0, 50).map(c => <tr key={c.id}><td className={c.side}>{c.sym} {c.side.toUpperCase()} {c.lev}x</td><td>{c.reason}</td><td>{new Date(c.ts).toLocaleString()}</td><td className={c.net >= 0 ? 'up' : 'dn'}>{sgn(c.net)}</td><td /></tr>)}</tbody></table> : <p>Nothing closed yet.</p>}
      </div>}
    </div>
  );
}
