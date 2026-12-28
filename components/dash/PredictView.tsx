'use client';
import { useSearchParams } from 'next/navigation';
// Predict: one market, one round every five minutes. Will it end the round at or above where it started?
// It stakes the same practice money as trading. The odds are a rough estimate from recent prices, not a forecast.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
import { CATEGORIES, futOf, type Category } from '@/lib/config';
import { available } from '@/lib/engine';
import { fmt, sgn, usd } from '@/lib/format';
import type { Pt } from '@/lib/gameFeed';
import { minuteCandles } from '@/lib/market';
import { AVERAGE, chanceYes, marketQuote } from '@/lib/predict';
import { usePersisted } from '@/lib/persist';
import { simAverage, simPrice, type Sim } from '@/lib/simPrice';
import type { Candle, Prediction } from '@/lib/types';
import { useDash } from './DashShell';
import { tone } from './markets';
import HistoryChart from './HistoryChart';
import RoundChart from './RoundChart';
import { RowBones } from './Skeleton';

const STAKES = [1, 5, 10, 25, 50];
const ROUND = 5 * 60_000;
const LOCK = 15_000;           // no entries in the last seconds, when the answer is nearly known
const BEFORE = 3 * 60_000;     // how much of the lead-up the chart shows

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

// each market's latest candles, so returning to one shows its charts at once
const seen = new Map<string, { sym: string; at: number; candles: Candle[]; sig: number; closed: boolean; failed?: boolean }>();

/** Recent one-minute candles: how much the market moves, and whether it is trading at all. */
function useMarket(sym: string, round: number) {
  const [state, setState] = useState<{ sym: string; at: number; candles: Candle[]; sig: number; closed: boolean; failed?: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      const at = Date.now();
      minuteCandles(futOf(sym)).then(({ candles, delayed }) => {
        const last = candles.slice(-240), returns = last.slice(1).map((c, i) => Math.log(c.c / last[i].c));
        const sig = Math.sqrt(returns.reduce((s, r) => s + r * r, 0) / returns.length / 60);
        const quiet = Date.now() - last[last.length - 1].t > (delayed ? 20 : 5) * 60_000;
        const next = { sym, at, candles: last, sig, closed: quiet || !(sig > 0) };
        seen.set(sym, next);
        if (alive) setState(next);
      }).catch(() => { if (alive) setState({ sym, at, candles: [], sig: 0, closed: true, failed: true }); });
    };
    load(); const t = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, [sym, round]);   // a new round asks again, for the price it starts at
  return state?.sym === sym ? state : seen.get(sym) ?? null;
}

/** A round's target: the average price of the minute before it (from that minute's candle). Once seen it is kept. */
function targetOf(sym: string, start: number, market: { at: number; candles: Candle[] } | null): number | null {
  const key = 'papertrader.round2.' + sym;
  try { const [at, v] = JSON.parse(sessionStorage.getItem(key) || '[]'); if (at === start) return v; } catch { /* ignore */ }
  if (!market || market.at < start) return null;
  const before = [...market.candles].reverse().find(c => c.t < start);
  if (!before) return null;
  const average = (before.o + before.h + before.l + before.c) / 4;
  try { sessionStorage.setItem(key, JSON.stringify([start, average])); } catch { /* ignore */ }
  return average;
}

export default function PredictView() {
  const { store, acct, rows, loading, addCoin, addFunds, watchMarket } = useDash();
  const [sym, setSym] = usePersisted('predict.sym', 'BTC');
  const asked = useSearchParams().get('sym');   // a market picked from a dashboard list
  useEffect(() => { if (asked) setSym(asked); }, [asked]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [cat, setCat] = useState<Category | 'All'>('All');
  const [q, setQ] = useState('');
  const [stake, setStake] = useState('5');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { watchMarket(sym); return () => watchMarket(null); }, [sym, watchMarket]);

  const f = futOf(sym);
  const start = Math.floor(now / ROUND) * ROUND, end = start + ROUND, leftMs = end - now;
  const market = useMarket(sym, start);
  // a closed market still takes practice rounds, on a simulated price that starts from its last real one
  const last = market?.candles[market.candles.length - 1];
  const sim: Sim | null = market && market.closed && !market.failed && last ? { base: last.c, sig: market.sig > 0 ? market.sig : 2e-5 } : null;
  const price = sim ? simPrice(sym, sim, now) : store.last[sym] ?? null;
  const calls = acct.predictions ?? [];
  const entries = calls.filter(c => c.sym === sym && c.ends === end);
  const target = entries.filter(e => !!e.sim === !!sim).at(-1)?.target ?? (sim ? simAverage(sym, sim, start) : targetOf(sym, start, market));

  // the live price, once a second, for the chart
  const ticks = useRef<{ sym: string; pts: Pt[] }>({ sym, pts: [] });
  useEffect(() => {
    const beat = () => {
      const t = Date.now(), p = store.last[sym];
      if (ticks.current.sym !== sym) ticks.current = { sym, pts: [] };
      if (p != null) ticks.current.pts = [...ticks.current.pts.filter(x => x.t > t - ROUND - BEFORE), { t, p }];
      setNow(t);
    };
    beat(); const id = setInterval(beat, 1000); return () => clearInterval(id);
  }, [sym, store]);
  const from = start - BEFORE;
  const live = sim ? Array.from({ length: Math.max(0, Math.floor((now - from) / 2000)) + 1 }, (_, i) => Math.min(now, from + i * 2000)).map(t => ({ t, p: simPrice(sym, sim, t) }))
    : ticks.current.sym === sym ? ticks.current.pts : [];
  // a delayed feed's candles stop some minutes ago, as its live price does: line the two up
  const lag = market && !sim && last && market.at - last.t > 3 * 60_000 ? market.at - last.t - 60_000 : 0;
  const firstLive = live[0]?.t ?? now;
  const points = [
    ...(market?.candles ?? []).flatMap(c => (c.c >= c.o ? [c.o, c.l, c.h, c.c] : [c.o, c.h, c.l, c.c]).map((p, i) => ({ t: c.t + lag + i * 19_000, p }))).filter(p => !sim && p.t >= from && p.t < firstLive),
    ...live.filter(p => p.t >= from),
  ].sort((a, b) => a.t - b.t);   // a delayed feed's newest candle can be stamped mid-minute

  const amount = Number(stake) || 0, free = available(acct);
  const move = price != null && market ? price * market.sig * Math.sqrt(ROUND / 1000) : 0;
  const lastMinute = live.filter(p => p.t >= end - AVERAGE * 1000).map(p => p.p);
  const odds = price != null && target != null && market && (!market.closed || sim)
    ? marketQuote(chanceYes(price, target, market.sig, leftMs / 1000, lastMinute), sym, now) : null;
  const problem = market?.failed ? 'No prices for this market just now.' 
    : !odds ? 'Getting the price and the target…' : leftMs < LOCK ? 'This round is closing. The next one starts in a moment.'
      : amount < 1 ? 'Stake at least $1.' : amount > free ? 'Not enough practice balance for that stake.' : '';
  const answer = (side: 'yes' | 'no', cents: number) => store.predict({ sym, target: target!, side, cents, stake: amount, ends: end, price: price!, ...(sim && { sim }) });

  const secs = Math.max(0, Math.ceil(leftMs / 1000));
  const list = rows.filter(r => (cat === 'All' || r.f.cat === cat) && (!q || (r.f.sym + ' ' + r.f.name).toLowerCase().includes(q.trim().toLowerCase())));
  const earlier = calls.filter(c => !(c.sym === sym && c.ends === end));
  const shown = [...earlier.filter(c => !c.result), ...earlier.filter(c => c.result).slice(0, 8)];
  // how the last rounds of this market went, from the candles
  const past = !market ? [] : Array.from({ length: 8 }, (_, i) => {
    const s = start - (8 - i) * ROUND, rev = [...market.candles].reverse();
    if (sim) return { s, up: simAverage(sym, sim, s + ROUND) >= simAverage(sym, sim, s) };
    const open = rev.find(c => c.t < s), close = rev.find(c => c.t < s + ROUND);
    return open && close && close.t >= s ? { s, up: close.c >= open.c } : null;
  }).filter((p): p is { s: number; up: boolean } => !!p);

  const state = (c: Prediction) => {
    if (c.result) return <b className={tone(c.pnl!)}>{sgn(c.pnl!)}</b>;
    const at = c.sim ? simPrice(c.sym, c.sim, Math.min(now, c.ends)) : store.last[c.sym];
    if (at == null) return <b>{c.ends <= now ? 'Settling…' : 'Open'}</b>;
    const winning = (at >= c.target) === (c.side === 'yes');
    return <b className={winning ? 'up' : 'dn'}>{winning ? 'Winning' : 'Losing'}</b>;
  };

  return (
    <div className="dbody">
      <main className="dashmain">
        <section className="tqcard" aria-label="This round">
          <div className="tqhead">
            <span className="mhead"><i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i><span><b>{f.name}: at or above the target?</b><small>Round {clock(start)} to {clock(end)}</small></span></span>
          </div>
          {sim && <p className="pqsim" role="note"><b>Market closed · simulated price.</b> {f.name} is not trading, so this round moves on a made-up price starting from its last real one, {fmt(sim.base, f.dec)}.</p>}
          <div className="pqstats">
            <div><span>Target</span><b>{target == null ? '—' : fmt(target, f.dec)}</b></div>
            <div><span>Current</span><b className={price != null && target != null ? tone(price - target) : ''}>{price == null ? '—' : fmt(price, f.dec)}</b>
              {price != null && target != null && <small>{price >= target ? 'Above' : 'Below'} by {fmt(Math.abs(price - target), f.dec)}</small>}</div>
            <div><span>Chance of Yes</span><b>{odds ? odds.chance + '%' : '—'}</b><small>{sim ? 'simulated price' : 'simulated market'}</small></div>
            <div><span>Time left</span><b>{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</b></div>
          </div>
          <RoundChart points={points} target={target} price={price} from={from} start={start} end={end} dec={f.dec} move={move} entries={entries} />
          {past.length > 0 && <div className="pqpast"><span>Earlier rounds</span>{past.map(p => <i key={p.s} className={p.up ? 'up' : 'dn'} title={clock(p.s) + ': ended ' + (p.up ? 'above' : 'below')}>{p.up ? '▲' : '▼'}</i>)}</div>}
          <div className="tqrow"><span>Stake</span>
            <div className="dchips">
              {STAKES.map(v => <button key={v} className={amount === v ? 'on' : ''} aria-pressed={amount === v} onClick={() => setStake(String(v))}>${v}</button>)}
              <input type="number" min={1} value={stake} onChange={e => setStake(e.target.value)} aria-label="Stake in dollars" />
              <button onClick={addFunds}>{usd(free)} free · Add</button>
            </div>
          </div>
          <div className="tqsides">
            {(['yes', 'no'] as const).map(side => (
              <button key={side} className={'pqbuy ' + (side === 'yes' ? 'up' : 'dn')} disabled={!!problem} onClick={() => answer(side, odds![side])}>
                <span>{side === 'yes' ? 'Yes' : 'No'}{odds ? ' · ' + odds[side] + '¢' : ''}</span>
                {odds && <small>pays {usd((amount * 100) / odds[side])}</small>}
              </button>
            ))}
          </div>
          <p className="dashnote" role="status">{problem || 'A right answer pays the amount shown; a wrong one loses the stake.'}</p>
          <details className="pqrules">
            <summary>How this round is priced and settled</summary>
            <p><b>Settles</b> on the average price of the last minute against the average of the minute before the round. At or above the target is Yes.</p>
            <p><b>Price is the chance.</b> A 60¢ Yes means about 60%, and pays $1 for every 60¢ staked.</p>
            <p><b>This is a simulation.</b> On Kalshi or Polymarket, traders set the price by buying and selling with each other. Here there are no other traders, so the app quotes a price from how far the market is from the target, how much it has been moving and the time left, plus a small random crowd lean. It is not a forecast or advice.</p>
          </details>
        </section>

        <HistoryChart candles={market?.candles ?? []} price={sim ? null : price} target={sim ? null : target} dec={f.dec} />

        <section aria-label="Your entries this round">
          <h2 className="mvtitle">Your entries this round<small>{entries.length}</small></h2>
          {entries.length ? (
            <div className="panel dtable"><table>
              <thead><tr><th>#</th><th>Time</th><th>Call</th><th>Entry price</th><th>Odds</th><th>Stake</th><th>Pays</th><th>Now</th></tr></thead>
              <tbody>{entries.map((c, i) => (
                <tr key={c.id}>
                  <td>{entries.length - i}</td><td>{clock(c.opened)}</td><td><b className={c.side === 'yes' ? 'up' : 'dn'}>{c.side === 'yes' ? 'Yes' : 'No'}</b></td>
                  <td>{fmt(c.price ?? null, f.dec)}</td><td>{c.cents}¢</td><td>{usd(c.stake)}</td><td>{usd((c.stake * 100) / c.cents)}</td><td>{state(c)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="dashnote">None yet. Answer Yes or No above, as often as you like until the round closes.</p>}
        </section>

        {shown.length > 0 && <section aria-label="Earlier entries">
          <div className="dashfilter"><h2>Earlier entries</h2><Link href="/trades" className="seeall">See the log</Link></div>
          {shown.map(c => (
            <div key={c.id} className="tqdone">
              <b>{c.sym}</b>
              <span>{clock(c.opened)}{c.sim && ' · simulated'} · {c.side === 'yes' ? 'Yes' : 'No'}, at or above {fmt(c.target, futOf(c.sym).dec)} · {usd(c.stake)}{c.final != null && ' · ended ' + fmt(c.final, futOf(c.sym).dec)}</span>
              {state(c)}
            </div>
          ))}
        </section>}
      </main>

      <aside className="drail" aria-label="Markets">
        <label className="dsearch"><Search aria-hidden="true" /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a market" aria-label="Find a market" /></label>
        <div className="dchips" role="group" aria-label="Market group">{(['All', ...CATEGORIES] as const).map(c => <button key={c} className={cat === c ? 'on' : ''} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
        <div className="tqmarkets">
          {loading ? <RowBones n={8} /> : list.map(r => (
            <button key={r.f.sym} className={r.f.sym === sym ? 'on' : ''} aria-pressed={r.f.sym === sym} onClick={() => setSym(r.f.sym)}>
              <i className="wlico" style={{ background: r.f.color }}>{r.f.sym[0]}</i>
              <span><b>{r.f.name}</b><small>{r.f.sym}</small></span>
              <em className={tone(r.pct)}>{r.pct == null ? '—' : (r.pct >= 0 ? '+' : '−') + Math.abs(r.pct).toFixed(2) + '%'}</em>
            </button>
          ))}
          {!loading && !list.length && <p className="dashnote">No market matches. Add it below.</p>}
        </div>
        <div className="dchips"><button onClick={() => addCoin('Crypto')}><Plus />Coin</button><button onClick={() => addCoin('Stocks')}><Plus />Stock</button></div>
      </aside>
    </div>
  );
}
