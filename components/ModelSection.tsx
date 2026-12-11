'use client';
import { useSyncExternalStore } from 'react';
import { fmt } from '@/lib/format';
import { HISTORY } from '@/lib/history';
import type { MarketFeed } from '@/lib/market';
import { FEATURES, features, HOLD, MIN_EV, predict, RR, STOP_ATR } from '@/lib/model';
import { modelStore } from '@/lib/modelStore';

const signed = (v: number, d = 2) => (v > 0 ? '+' : '') + v.toFixed(d);
const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'dn' : '');
const Row = ({ k, v, cls = '' }: { k: string; v: string; cls?: string }) => <div className="reading"><span>{k}</span><span className={cls}>{v}</span></div>;

export default function ModelSection({ feed, dec }: { feed: MarketFeed; dec: number }) {
  useSyncExternalStore(modelStore.subscribe, modelStore.version, () => 0);
  const e = modelStore.get(feed.fs.sym, feed.tf.k);
  const run = () => { void modelStore.run(feed.fs, feed.tf); };

  if (feed.mode !== 'live') return <div className="note">Needs a live connection: it learns from real past candles only.</div>;
  if (!e || e.state !== 'ready') return <>
    <button className="mini" disabled={e?.state === 'loading'} onClick={run}>{e?.state === 'loading' ? `Loading history… ${e.n.toLocaleString()}` : `Analyse ${feed.fs.sym} ${feed.tf.k} history`}</button>
    {e?.state === 'error' && <div className="note dn">Could not analyse: {e.message}</div>}
    <div className="note">Fits a probability model to up to {HISTORY.toLocaleString()} past candles and tests it on candles it did not learn from.</div>
  </>;

  const { model, rules } = e, t = model.test;
  const cs = feed.candles, i = cs.length - 2, { x, atr } = features(cs), v = x[i];   // last closed candle
  const call = v ? predict(model.fit, v) : null;
  const side = call?.side ?? null, price = cs[cs.length - 1]?.c ?? 0, risk = STOP_ATR * (atr[i] ?? 0), d = side === 'short' ? -1 : 1;
  // what pushes the probability, for the side with the better expected value
  const shown = call && (call.long.ev >= call.short.ev ? 'long' : 'short');
  const drivers = v && shown ? v.map((value, j) => ({ name: FEATURES[j], push: model.fit[shown].w[j + 1] * Math.max(-4, Math.min(4, (value - model.fit.mean[j]) / model.fit.sd[j])) }))
    .sort((a, b) => Math.abs(b.push) - Math.abs(a.push)).slice(0, 4) : [];

  return <>
    <div className="score"><b className={side && model.proven ? (side === 'long' ? 'up' : 'dn') : ''}>{!call ? 'Waiting for candles' : !side ? 'No trade' : `${model.proven ? 'Call' : 'Leans'}: ${side.toUpperCase()}`}</b></div>
    <div className={'note ' + (model.proven ? 'up' : 'dn')}>{model.proven ? 'Passed the test on unseen candles. That is past data, not a promise.' : 'No proven edge on unseen candles. Do not rely on this call.'}</div>
    {call && <>
      {(['long', 'short'] as const).map(s => <Row key={s} k={`${s === 'long' ? 'Long' : 'Short'}: chance of profit ${(call[s].p * 100).toFixed(0)}%`} v={`EV ${signed(call[s].ev)} R`} cls={tone(call[s].ev)} />)}
      {side && <div className="note">From {fmt(price, dec)}: stop {fmt(price - d * risk, dec)} · target {fmt(price + d * risk * RR, dec)} · close after {HOLD} candles.</div>}
      <div className="lblr">What moves the {shown} odds most</div>
      {drivers.map(r => <Row key={r.name} k={r.name} v={signed(r.push)} cls={tone(r.push)} />)}
    </>}
    <div className="lblr">Test on unseen candles</div>
    <Row k="Calls taken" v={String(t.trades)} />
    {t.trades > 1 && <>
      <Row k="Win rate" v={`${t.winPct.toFixed(0)}%`} />
      <Row k="Average per call, after fees" v={`${signed(t.avgR)} R`} cls={tone(t.avgR)} />
      <Row k="95% range of the average" v={`${signed(t.low)} to ${signed(t.high)}`} />
      <Row k="Total" v={`${signed(t.totalR, 1)} R`} cls={tone(t.totalR)} />
    </>}
    <Row k={`Rules signal, ${rules.trades} trades`} v={`${signed(rules.avgR)} R each`} cls={tone(rules.avgR)} />
    <div className="note">{e.candles.toLocaleString()} candles from {e.source}, {new Date(model.from).toLocaleDateString()} to {new Date(model.to).toLocaleDateString()}. A call needs EV above +{MIN_EV} R. “Proven” needs 100+ test calls and a 95% range wholly above zero.</div>
    <button className="mini" onClick={run}>Re-run with latest data</button>
  </>;
}
