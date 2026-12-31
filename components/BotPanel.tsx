'use client';
import { useEffect, useMemo, useState } from 'react';
import { AHEAD, botInputs, readers, vote, type Study } from '@/lib/bot';
import { fmt } from '@/lib/format';
import { atrCalc } from '@/lib/indicators';
import { loadHistory } from '@/lib/history';
import { HOLD, MIN_EV, predict, RR, STOP_ATR } from '@/lib/model';
import type { MarketFeed } from '@/lib/market';

type State = { s: 'loading'; text: string } | { s: 'error'; text: string } | { s: 'ready'; study: Study; source: string };
const cache = new Map<string, State>();   // one study per market and timeframe, for the visit
const signed = (v: number, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d);

export default function BotPanel({ feed, onClose }: { feed: MarketFeed; onClose: () => void }) {
  const fs = feed.fs, tf = feed.tf, key = `${fs.sym}|${tf.k}`, live = feed.mode === 'live';
  const [, redraw] = useState(0);
  const state = cache.get(key);

  async function run() {
    const put = (s: State) => { cache.set(key, s); redraw(n => n + 1); };
    put({ s: 'loading', text: 'Loading history…' });
    try {
      // metals have no long history to fetch: they use the candles on the chart
      const own = !!fs.yahoo;
      const { candles, source } = own ? { candles: feed.candles.slice(), source: 'Yahoo Finance' }
        : await loadHistory(fs, tf, n => put({ s: 'loading', text: `Loading history… ${n.toLocaleString()} candles` }));
      put({ s: 'loading', text: `Studying ${candles.length.toLocaleString()} candles…` });
      const worker = new Worker(new URL('../lib/bot.worker.ts', import.meta.url));
      worker.onmessage = e => { worker.terminate(); put(e.data.error ? { s: 'error', text: e.data.error } : { s: 'ready', study: e.data.study, source }); };
      worker.onerror = () => { worker.terminate(); put({ s: 'error', text: 'The study could not run in this browser.' }); };
      worker.postMessage({ candles, sec: tf.sec });
    } catch (e) { put({ s: 'error', text: e instanceof Error ? e.message : 'failed' }); }
  }
  // metals wait for the chart's own candles to arrive
  useEffect(() => { if (live && !cache.has(key)) void run(); }, [key, live]);

  const cs = feed.candles, i = cs.length - 2, closed = cs[i]?.t;   // the last closed candle
  const now = useMemo(() => (i >= 200 ? { all: readers(cs, tf.sec), x: botInputs(cs, tf.sec).x[i] } : null), [key, closed, cs.length]);

  let body;
  if (!live) body = <p className="note">Needs live prices. It never studies simulated ones.</p>;
  else if (!now) body = <p className="note">Waiting for enough candles…</p>;
  else {
    const study = state?.s === 'ready' ? state.study : null;
    const votes = now.all.map(r => vote(r, i)), longs = votes.filter(v => v > 0).length, shorts = votes.filter(v => v < 0).length;
    const call = study && now.x ? predict(study.model.fit, now.x) : null;
    const long = call ? Math.round((call.long.p / (call.long.p + call.short.p || 1)) * 100) : null;
    const t = study?.model.test, proven = study?.model.proven;
    const confidence = !t ? '…' : proven ? 'Passed the test' : t.avgR > 0 && t.trades > 1 ? 'Low: could be luck' : 'None';
    const need = 100 / (1 + RR);
    const risk = STOP_ATR * (atrCalc(cs, 14)[i] ?? 0), d = call?.side === 'short' ? -1 : 1, price = cs[cs.length - 1].c;
    body = <>
      {long != null && <>
        <div className="botsplit" role="img" aria-label={`Long ${long} percent, short ${100 - long} percent`}>
          <i className="l" style={{ width: long + '%' }} /><i className="s" style={{ width: 100 - long + '%' }} />
        </div>
        <div className="botpct"><b className="up">LONG {long}%</b><b className="dn">SHORT {100 - long}%</b></div>
        <p className="note">How the model’s two odds compare. It is not the chance of winning: that is below, with the test.</p>
      </>}
      {state?.s === 'loading' && <p className="note">{state.text}</p>}
      {state?.s === 'error' && <p className="note dn">Could not study: {state.text}. A longer timeframe may have enough candles.</p>}
      {call && study && t && <>
        <div className="reading"><span>Verdict</span><b className={call.side && proven ? (call.side === 'long' ? 'up' : 'dn') : ''}>{!call.side ? 'No trade' : `${proven ? 'Call' : 'Leans'} ${call.side.toUpperCase()}`}</b></div>
        <div className="reading"><span>Confidence</span><b className={proven ? 'up' : 'dn'}>{confidence}</b></div>
        <p className={'note ' + (proven ? 'up' : 'dn')}>{proven ? 'It made money after fees on candles it did not learn from. That is the past, not a promise.' : 'No proven edge on candles it did not learn from. Do not trade on this number.'}</p>
        <div className="reading"><span>Chance a long reaches its target</span><span>{(call.long.p * 100).toFixed(0)}%</span></div>
        <div className="reading"><span>Chance a short reaches its target</span><span>{(call.short.p * 100).toFixed(0)}%</span></div>
        {call.side && <p className="note">From {fmt(price, fs.dec)}: stop {fmt(price - d * risk, fs.dec)} · target {fmt(price + d * risk * RR, fs.dec)} · give up after {HOLD} candles.</p>}

        <h4>Full study: test on unseen candles</h4>
        <div className="reading"><span>Trades taken</span><span>{t.trades}</span></div>
        {t.trades > 1 && <>
          <div className="reading"><span>Win rate (needs about {need.toFixed(0)}% plus fees)</span><span>{t.winPct.toFixed(0)}%</span></div>
          <div className="reading"><span>Average per trade, after fees</span><span className={t.avgR > 0 ? 'up' : 'dn'}>{signed(t.avgR)} R</span></div>
          <div className="reading"><span>95% range of that average</span><span>{signed(t.low)} to {signed(t.high)}</span></div>
          <div className="reading"><span>Total</span><span className={t.totalR > 0 ? 'up' : 'dn'}>{signed(t.totalR, 1)} R</span></div>
        </>}
        <p className="note">{study.candles.toLocaleString()} candles from {state!.s === 'ready' ? state!.source : ''}. A call needs an expected value above +{MIN_EV} R. “Passed” needs 100+ test trades with the whole 95% range above zero. 1 R is the amount risked to the stop.</p>
      </>}

      <h4>Indicators now: {longs} long · {shorts} short · {votes.length - longs - shorts} neither</h4>
      <table className="botvotes">
        <thead><tr><th>Indicator</th><th>Says</th><th title={`How often it pointed the way price had gone ${AHEAD} candles later. 50% is a coin flip.`}>Right</th></tr></thead>
        <tbody>{now.all.map((r, k) => { const rec = study?.records[k]; return (
          <tr key={r.name}><td title={r.says}>{r.name}</td><td className={votes[k] > 0 ? 'up' : votes[k] < 0 ? 'dn' : ''}>{votes[k] > 0 ? 'Long' : votes[k] < 0 ? 'Short' : '–'}</td><td>{rec?.n ? rec.hit.toFixed(0) + '%' : '…'}</td></tr>
        ); })}</tbody>
      </table>
      <p className="note">“Right” is each indicator alone, {AHEAD} candles ahead, before fees: 50% is a coin flip. The indicators use their usual numbers, and many say nearly the same thing, so agreement between them is weaker evidence than it looks.</p>
      {study && <button className="mini" onClick={run}>Study again with the latest candles</button>}
    </>;
  }
  return (
    <aside className="botpanel" aria-label="Long or short bot">
      <div className="pickhead"><b>Long / Short bot · {fs.sym} {tf.k}</b><button className="ghost" onClick={onClose} aria-label="Close">✕</button></div>
      <div className="botbody">{body}</div>
    </aside>
  );
}
