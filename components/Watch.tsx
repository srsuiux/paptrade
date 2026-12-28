'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { futOf, FUT_SYMS, tradable, TFS } from '@/lib/config';
import { fmt, stamp } from '@/lib/format';
import { score, SOURCES, toCsv, watch, type Call, type Source } from '@/lib/watch';

const signed = (v: number, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d);
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
const RESULT = { open: 'Running', target: 'Target hit', stop: 'Stopped', time: 'Time up', void: 'Not checkable' } as const;
const GROUPS = { source: 'Indicator', tf: 'Timeframe', sym: 'Coin', side: 'Long / short' } as const;
type Group = keyof typeof GROUPS;

export default function Watch({ coin }: { coin: string }) {
  useSyncExternalStore(watch.subscribe, () => watch.version, () => 0);
  const [group, setGroup] = useState<Group>('source');
  const [confirm, setConfirm] = useState(false);
  // opening this screen for the first time starts the session
  useEffect(() => { watch.load(); if (watch.get().startedAt == null) watch.start(coin); }, [coin]);

  const s = watch.get(), all = score(s.calls);
  const keys = group === 'source' ? Object.keys(SOURCES) : [...new Set(s.calls.map(c => c[group]))];
  const label = (k: string) => (group === 'source' ? SOURCES[k as Source] : k);
  const csv = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toCsv(s.calls)], { type: 'text/csv' }));
    a.download = `indicator-watch-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const price = (c: Call, v: number) => fmt(v, futOf(c.sym).dec);

  return (
    <div id="watch">
      <div className="pf-head">
        <div><h2>Indicator watch</h2><div className="muted">Every long and short call is recorded and followed to its stop, target or time limit. No trade is placed.</div></div>
        <span className="pill">{s.active ? 'WATCHING' : 'STOPPED'}</span>
      </div>

      <div className="wbar">
        {s.active ? <button className="mini" onClick={() => watch.stop()}>■ Stop</button> : <button className="mini accent" onClick={() => watch.start(coin)}>▶ {s.startedAt ? 'Resume' : 'Start'}</button>}
        <button className="mini" disabled={!s.calls.length} onClick={csv}>Download CSV</button>
        <button className="mini" onClick={() => { if (confirm) { watch.reset(); setConfirm(false); } else setConfirm(true); }} onBlur={() => setConfirm(false)}>{confirm ? 'Click again to erase all calls' : 'Reset'}</button>
        <span className="muted">{s.startedAt ? `Since ${stamp(s.startedAt)}` : 'Not started'}{watch.note ? ` · ${watch.note}` : watch.lastRun && s.active ? ` · checked ${new Date(watch.lastRun).toLocaleTimeString()}` : ''}</span>
      </div>
      <div className="wbar">
        <span className="muted">Coins</span><div className="seg">{FUT_SYMS.filter(f => s.coins.includes(f.sym) || (!f.extra && tradable(f))).map(f => <button key={f.sym} className={s.coins.includes(f.sym) ? 'on' : ''} aria-pressed={s.coins.includes(f.sym)} onClick={() => watch.toggle('coins', f.sym)}>{f.sym}</button>)}</div>
        <span className="muted">Timeframes</span><div className="seg">{TFS.map(t => <button key={t.k} className={s.tfs.includes(t.k) ? 'on' : ''} aria-pressed={s.tfs.includes(t.k)} onClick={() => watch.toggle('tfs', t.k)}>{t.k}</button>)}</div>
      </div>
      {watch.error && <div className="note dn">{watch.error}</div>}

      <div className="cards">
        <div className="sc"><label>Calls</label><b>{all.calls}</b><small>{all.open} still running</small></div>
        <div className="sc"><label>Win rate</label><b>{all.closed ? all.winPct.toFixed(0) + '%' : '—'}</b><small>{all.wins} of {all.closed} finished</small></div>
        <div className="sc"><label>Average per call</label><b className={tone(all.avgR)}>{all.closed ? signed(all.avgR) + ' R' : '—'}</b><small>after fees</small></div>
        <div className="sc"><label>Total</label><b className={tone(all.totalR)}>{all.closed ? signed(all.totalR, 1) + ' R' : '—'}</b><small>1 R = the risk to the stop</small></div>
      </div>

      <div className="wbar"><span className="muted">Score by</span><div className="seg">{(Object.keys(GROUPS) as Group[]).map(g => <button key={g} className={g === group ? 'on' : ''} onClick={() => setGroup(g)}>{GROUPS[g]}</button>)}</div></div>
      <div className="wtable"><table>
        <thead><tr><th>{GROUPS[group]}</th><th>Calls</th><th>Running</th><th>Finished</th><th>Win rate</th><th>Average</th><th>Total</th></tr></thead>
        <tbody>{keys.map(k => { const g = score(s.calls.filter(c => c[group] === k)); return (
          <tr key={k}><td>{label(k)}{g.closed > 0 && g.closed < 30 && <small className="muted"> · too few to judge</small>}</td><td>{g.calls}</td><td>{g.open}</td><td>{g.closed}</td>
            <td>{g.closed ? g.winPct.toFixed(0) + '%' : '—'}</td><td className={tone(g.avgR)}>{g.closed ? signed(g.avgR) + ' R' : '—'}</td><td className={tone(g.totalR)}>{g.closed ? signed(g.totalR, 1) + ' R' : '—'}</td></tr>); })}</tbody>
      </table></div>

      <h3>Latest calls</h3>
      {s.calls.length ? <div className="wtable"><table>
        <thead><tr><th>Time</th><th>Market</th><th>Indicator</th><th>Call</th><th>Entry</th><th>Stop</th><th>Target</th><th>Result</th><th>R</th></tr></thead>
        <tbody>{[...s.calls].sort((a, b) => b.at - a.at).slice(0, 100).map(c => (
          <tr key={c.id}><td>{stamp(c.at)}</td><td>{c.sym} {c.tf}</td><td>{SOURCES[c.source]}</td><td className={c.side === 'long' ? 'up' : 'dn'}>{c.side.toUpperCase()}</td>
            <td>{price(c, c.entry)}</td><td>{price(c, c.sl)}</td><td>{price(c, c.tp)}</td><td>{RESULT[c.status]}</td><td className={tone(c.r ?? 0)}>{c.r != null ? signed(c.r) : '—'}</td></tr>))}</tbody>
      </table></div> : <div className="muted">No calls yet. A call appears when an indicator flips on a newly closed candle, so on 1m expect the first ones within a few minutes.</div>}

      <div className="note">All calls use the same exits so they can be compared: stop {1.5} × ATR, target 2 × the stop, 48 candles at most, 0.05% fee each side. A win needs to be right more than about 1 time in 3, plus fees. It tracks while this app is open; missed candles are replayed when you return (news calls are not).</div>
    </div>
  );
}
