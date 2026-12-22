'use client';
// A lesson: ROUNDS calls on BTC-PERP / ETH-PERP. Calls can overlap: buy a new one while others are still running.
// Layout: live call chart | history chart, your open calls, the call history, and a dock at the bottom to place the next call.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GSYMS, MAX_HEARTS, ROUNDS, SNAP_KEY, TAB_ID, UNITS, HIST_TFS, LOG_MAX,
  callSecs, candleSecs, durLong, durShort, lessonId, loadSnap, makeQuestion, saveSnap, starsFor, today, yesWins,
  type Call, type GameState, type OpenCall, type Prefs, type Question, type Settled,
} from '@/lib/game';
import { fairChance, fmtX, modelFor, quote } from '@/lib/odds';
import { setRunAt } from '@/lib/runs';
import { priceAt, type Feed } from '@/lib/gameFeed';
import { ChartPicker, Confetti, GIcon, Price, Ring, money, pick, pts, sfx, signed, useNow } from './ui';
import { HistoryChart, Spark } from './charts';

const WIN_LINES = ['Nice call!', 'Spot on!', 'Sharp read!', 'You nailed it!', 'Great trade!'];
const LOSS_LINES = ['Not this time', 'The market disagreed', 'Close one', 'Shake it off'];
const TOAST_MS = 5000;

type Phase = 'intro' | 'play' | 'done' | 'failed';

export function Lesson({ u, l, g, update, feed, onExit, token }: {
  u: number; l: number; g: GameState; feed: Feed;
  update: (fn: (s: GameState) => GameState) => void; onExit: () => void;
  token: string;   // this run's private link token (the address bar never names the lesson or the call)
}) {
  const unit = UNITS[u];
  const secs = callSecs(unit, g.prefs);
  const [snap] = useState(() => loadSnap(u, l));   // where this lesson was before a reload, if anywhere
  const [run] = useState(() => snap?.run ?? Date.now());
  const [phase, setPhase] = useState<Phase>(snap?.phase ?? 'intro');
  const [q, setQ] = useState<Question | null>(snap?.q ?? null);
  const [qty, setQty] = useState(snap?.qty ?? g.prefs.qty);
  const [open, setOpen] = useState<OpenCall[]>(snap?.open ?? []);
  const [settled, setSettled] = useState<Settled[]>(snap?.settled ?? []);
  const [placed, setPlaced] = useState(snap?.placed ?? 0);
  const [results, setResults] = useState<(boolean | null)[]>(snap?.results ?? []);
  const [tally, setTally] = useState(snap?.tally ?? { wins: 0, pnl: 0, xp: 0, combo: 0 });
  const [stars, setStars] = useState(snap?.stars ?? 0);
  const [focus, setFocus] = useState<number | null>(snap?.focus ?? null);   // which open call the live chart follows; null = the ticket
  const [nextId, setNextId] = useState(snap?.nextId ?? 1);
  const [leaving, setLeaving] = useState(false);
  const [elsewhere, setElsewhere] = useState(false);   // the lesson is now being played in another tab
  const done = useRef(new Set<number>(snap?.settled.map(s => s.id) ?? []));
  const now = useNow(200);
  const setPrefs = (p: Partial<Prefs>) => update(st => ({ ...st, prefs: { ...st.prefs, ...p } }));

  // only one tab plays a lesson
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== SNAP_KEY) return;
      try { const s = JSON.parse(e.newValue || 'null'); if (!s || s.tab !== TAB_ID) setElsewhere(true); } catch { /* ignore */ }
    };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }, []);

  // keep the lesson saved, and note how far this private link has got
  useEffect(() => {
    if (elsewhere) return;
    saveSnap({ v: 2, u, l, run, phase, q, qty, open, settled, placed, results, tally, stars, focus, nextId });
    setRunAt(token, phase === 'intro' ? 0 : Math.min(placed + (open.length ? 0 : 1), ROUNDS));
  }, [u, l, run, phase, q, qty, open, settled, placed, results, tally, stars, focus, nextId, elsewhere, token]);

  const newQuestion = useCallback(() => setQ(makeQuestion(unit, feed.price, feed.sig, secs)), [unit, feed.price, feed.sig, secs]);
  useEffect(() => { if (phase === 'play' && !q && feed.price.BTC != null) newQuestion(); }, [phase, q, feed.price.BTC, newQuestion]);
  const begin = () => { sfx('tap'); newQuestion(); setPhase('play'); };

  /* ---- prices ---- */
  // odds: a fair chance from live volatility and momentum (lib/odds.ts), then a price with a small spread
  const mdl = { BTC: modelFor(feed.hist.BTC, feed.sig.BTC), ETH: modelFor(feed.hist.ETH, feed.sig.ETH) };
  const chanceOf = (qq: Question, t: number) => {
    const S = feed.price[qq.sym];
    const live = qq.kind === 'updown' && qq.lo == null && S != null ? { ...qq, lo: S } : qq;
    const p = S != null ? fairChance(live, S, mdl[qq.sym], t) : 0.5;
    return { S, live, p, quote: quote(p) };
  };
  const ticket = q ? chanceOf(q, q.secs) : null;
  const yesC = ticket ? ticket.quote.yes : 52, noC = ticket ? ticket.quote.no : 52;
  const chance = Math.round((ticket?.p ?? 0.5) * 100);
  // what a call sells for if you cash out now: the bid side of the spread
  const worth = (c: OpenCall) => { const { quote: qt } = chanceOf(c.q, Math.max(0, (c.end - now) / 1000)); return (c.side === 'yes' ? qt.yesBid : qt.noBid) * c.qty; };

  const canBuy = phase === 'play' && placed < ROUNDS && g.hearts > 0 && !elsewhere;
  const buy = (side: 'yes' | 'no') => {
    if (!canBuy || !ticket?.live || ticket.S == null) return;
    const price = side === 'yes' ? yesC : noC, cost = price * qty;
    if (cost > g.points) return;
    sfx('tap');
    const t = Date.now(), id = nextId;
    setOpen(o => [...o, { id, side, price, qty, start: t, end: t + ticket.live.secs * 1000, q: ticket.live }]);
    setNextId(id + 1); setPlaced(n => n + 1); setFocus(id);
    update(s => ({ ...s, points: s.points - cost }));
    if (placed + 1 < ROUNDS) newQuestion(); else setQ(null);
  };

  /* ---- settling (several can end at once) ---- */
  const settle = useCallback((items: { c: OpenCall; result: Call['result']; payout: number; final: number }[]) => {
    const fresh = items.filter(it => !done.current.has(it.c.id));
    if (!fresh.length) return;
    fresh.forEach(it => done.current.add(it.c.id));
    let combo = tally.combo, wins = 0, pnlSum = 0, xpSum = 0, hearts = 0, best = 0;
    const out: Settled[] = [], logs: Call[] = [], res: (boolean | null)[] = [];
    for (const { c, result, payout, final } of fresh.sort((a, b) => a.c.end - b.c.end)) {
      const pnl = payout - c.price * c.qty;
      const won = result === 'win' || (result === 'cashout' && pnl > 0), lost = result === 'loss' || (result === 'cashout' && pnl < 0);
      combo = won ? combo + 1 : 0; best = Math.max(best, combo);
      const xp = won ? 10 + Math.min(combo - 1, 4) * 2 : 0;
      const headline = result === 'push' ? 'A tie: points back' : result === 'cashout' ? (won ? 'Cashed out in profit' : lost ? 'Cut the loss' : 'Cashed out even') : won ? pick(WIN_LINES) : pick(LOSS_LINES);
      wins += won ? 1 : 0; pnlSum += pnl; xpSum += xp; hearts += lost ? 1 : 0;
      res.push(won ? true : lost ? false : null);
      out.push({ id: c.id, result, pnl, final, xp, q: c.q, side: c.side, qty: c.qty, price: c.price, headline, at: Date.now() });
      logs.push({ ts: Date.now(), sym: c.q.sym, text: c.q.text, side: c.side, price: c.price, qty: c.qty, pnl, result, start: c.start, secs: c.q.secs, final, xp, lesson: lessonId(u, l), run });
    }
    const ids = new Set(fresh.map(it => it.c.id));
    setOpen(o => o.filter(c => !ids.has(c.id)));
    setFocus(f => (f != null && ids.has(f) ? null : f));
    setSettled(s => [...s, ...out]);
    setResults(r => [...r, ...res]);
    setTally(t => ({ wins: t.wins + wins, pnl: t.pnl + pnlSum, xp: t.xp + xpSum, combo }));
    sfx(res.includes(true) ? 'win' : res.includes(false) ? 'loss' : 'tap');
    const payout = fresh.reduce((a, it) => a + it.payout, 0);
    update(s => ({
      ...s, points: s.points + payout, xp: s.xp + xpSum,
      hearts: Math.max(0, s.hearts - hearts), heartsAt: hearts && s.hearts >= MAX_HEARTS ? Date.now() : s.heartsAt,
      calls: s.calls + fresh.length, wins: s.wins + wins, bestCombo: Math.max(s.bestCombo, best),
      quest: { ...s.quest, wins: s.quest.wins + wins, xp: s.quest.xp + xpSum },
      log: [...logs.reverse(), ...s.log].slice(0, LOG_MAX),
    }));
  }, [tally.combo, update, u, l, run]);

  // settle calls whose time is up, at the price recorded at their end
  useEffect(() => {
    if (elsewhere || phase !== 'play') return;
    const due: { c: OpenCall; result: Call['result']; payout: number; final: number }[] = [];
    for (const c of open) {
      if (now < c.end) continue;
      const late = now - c.end > 1500;
      if (late && !feed.seeded) continue;
      const final = late ? priceAt(feed.hist[c.q.sym], c.end) ?? feed.price[c.q.sym] : feed.price[c.q.sym];
      if (final == null) continue;
      const y = yesWins(c.q, final);
      if (y === null) due.push({ c, result: 'push', payout: c.price * c.qty, final });
      else { const w = (c.side === 'yes') === y; due.push({ c, result: w ? 'win' : 'loss', payout: w ? 100 * c.qty : 0, final }); }
    }
    if (due.length) settle(due);
  }, [now, open, phase, feed.price, feed.hist, feed.seeded, settle, elsewhere]);

  const cashOut = (c: OpenCall) => {
    const S = feed.price[c.q.sym];
    if (S == null || elsewhere) return;
    settle([{ c, result: 'cashout', payout: worth(c), final: S }]);
  };

  // the lesson ends when every call is placed and settled; out of hearts ends it early
  useEffect(() => {
    if (phase !== 'play' || open.length) return;
    if (placed >= ROUNDS) {
      const t = setTimeout(() => {
        const st = starsFor(tally.wins), bonus = 20 + (st === 3 ? 10 : 0);
        setStars(st); setTally(x => ({ ...x, xp: x.xp + bonus }));
        update(s => {
          const id = lessonId(u, l), d = today(), y = new Date(); y.setDate(y.getDate() - 1);
          const streak = s.lastDay === d ? s.streak : s.lastDay === y.toLocaleDateString('en-CA') ? s.streak + 1 : 1;
          return { ...s, xp: s.xp + bonus, stars: { ...s.stars, [id]: Math.max(s.stars[id] ?? 0, st) }, streak, lastDay: d, quest: { ...s.quest, xp: s.quest.xp + bonus, lessons: s.quest.lessons + 1 } };
        });
        sfx('done'); setPhase('done');
      }, 1600);
      return () => clearTimeout(t);
    }
    if (g.hearts <= 0) { const t = setTimeout(() => setPhase('failed'), 1600); return () => clearTimeout(t); }
  }, [phase, open.length, placed, g.hearts, tally.wins, update, u, l]);

  // keyboard: Y / N to call from the dock, C to cash out the call in focus, Enter to start or leave
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (elsewhere || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      const key = e.key.toLowerCase();
      if (phase === 'play' && (key === 'y' || key === '1')) buy('yes');
      else if (phase === 'play' && (key === 'n' || key === '2')) buy('no');
      else if (phase === 'play' && key === 'c') { const c = open.find(o => o.id === focus); if (c) cashOut(c); }
      else if (key === 'enter') { if (phase === 'intro') begin(); else if (phase === 'done' || phase === 'failed') onExit(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  const exit = () => { if (open.length && !leaving) { setLeaving(true); setTimeout(() => setLeaving(false), 3000); return; } onExit(); };

  /* ---- what the live chart follows ---- */
  const fc = open.find(o => o.id === focus) ?? null;
  const shownQ = fc?.q ?? (ticket?.live ?? q);
  const sym = shownQ?.sym ?? (unit.sym === 'mix' ? 'BTC' : unit.sym);
  const symName = GSYMS[sym].name;
  const isUD = shownQ?.kind === 'updown';
  const histLines = [...open.filter(o => o.q.sym === sym).flatMap(o => [o.q.lo, o.q.hi]), ...(!fc && q && q.sym === sym && q.kind !== 'updown' ? [q.lo, q.hi] : [])].filter((v): v is number => v != null);
  const others = open.filter(o => o.id !== fc?.id && o.q.sym === sym).map(o => ({ lo: o.q.lo, hi: o.q.hi, end: o.end }));
  const toasts = settled.filter(s => now - s.at < TOAST_MS).slice(-3);

  return (
    <div className={'gm-lesson' + (phase === 'play' ? ' docked' : '')}>
      {elsewhere && (
        <div className="gm-elsewhere" role="dialog" aria-label="Lesson open in another tab">
          <div className="gm-card">
            <h4>This lesson is open in another tab</h4>
            <p className="gm-muted">It can only be played in one tab at a time, so calls are never settled twice.</p>
            <div className="gm-elsewhere-btns">
              <button className="gm-btn go" onClick={() => window.location.reload()}>Play here</button>
              <button className="gm-btn ghost" onClick={() => { window.location.href = window.location.pathname; }}>Back to the path</button>
            </div>
          </div>
        </div>
      )}

      <header className="gm-top">
        <div className="gm-top-in lesson">
          <button className={'gm-iconbtn' + (leaving ? ' warn' : '')} onClick={exit} title="Leave the lesson" aria-label="Leave the lesson">
            {leaving ? <span className="gm-leave">Leave? {open.length} open call{open.length > 1 ? 's are' : ' is'} lost</span> : <GIcon n="x" />}
          </button>
          <div className="gm-steps" aria-label={`${results.length} of ${ROUNDS} calls settled`}>
            {Array.from({ length: ROUNDS }, (_, i) => {
              const r = results[i], isOpen = i >= results.length && i < placed;
              return <i key={i} className={i < results.length ? (r === true ? 'win' : r === false ? 'loss' : 'neu') : isOpen ? 'cur' : ''} />;
            })}
          </div>
          {tally.combo >= 2 && <span className="gm-combo"><GIcon n="flame" size={14} />{tally.combo}× combo</span>}
          <div className="gm-stats compact">
            <span className="gm-stat" title="Points"><GIcon n="coin" size={16} /><b>{pts(g.points)}</b></span>
            <span className="gm-stat loss" title="Hearts"><GIcon n="heart" size={16} /><b>{g.hearts}</b></span>
          </div>
        </div>
      </header>

      <div className="gm-stage wide">
        {phase === 'intro' && (
          <div className="gm-split gm-intro">
            <section className="gm-panel gm-intro-main">
              <div className="gm-intro-head">
                <div className="gm-mascot"><GIcon n="chart" size={40} /></div>
                <div>
                  <small className="neu">Unit {u + 1} · Lesson {l + 1}</small>
                  <h2>{unit.title}</h2>
                  <p className="gm-intro-sub">{unit.sub}</p>
                </div>
              </div>
              <ol className="gm-steps-how">
                <li><i>1</i><div><b>Pick {unit.kind === 'updown' ? 'Higher or Lower' : unit.kind === 'strike' ? 'Above or Below the line' : 'Inside or Outside the band'}</b><span>Each side shows its price and what it pays if you are right.</span></div></li>
                <li><i>2</i><div><b>Watch it live</b><span>The chart follows your call until the timer ends. You can place several at once.</span></div></li>
                <li><i>3</i><div><b>Wait, or cash out</b><span>Sell early to lock in a gain or cut a loss before the end.</span></div></li>
              </ol>
              <button className="gm-btn big go" onClick={begin}>Let&rsquo;s go <span className="key">Enter</span></button>
            </section>

            <div className="gm-intro-side">
              <section className="gm-panel gm-intro-live">
                <div><small>{unit.sym === 'mix' ? 'BTC-PERP' : GSYMS[unit.sym].name} live price</small><Price sym={unit.sym === 'mix' ? 'BTC' : unit.sym} feed={feed} /></div>
                <span className="gm-muted">Real market prices, practice points</span>
              </section>
              <section className="gm-panel">
                <div className="gm-panel-h"><b>What to expect</b><span className="gm-muted">{unit.sym === 'mix' ? 'BTC-PERP and ETH-PERP' : GSYMS[unit.sym].name}</span></div>
                <div className="gm-facts">
                  <div><small>Calls</small><b>{ROUNDS}</b></div>
                  <div><small>Each lasts</small><b>{durShort(secs)}</b></div>
                  <div><small>Size</small><b>{qty} contract{qty > 1 ? 's' : ''}</b></div>
                  <div className="win"><small>Right call</small><b>+10 XP</b></div>
                  <div className="loss"><small>Wrong call</small><b>−1 heart</b></div>
                  <div><small>Hearts left</small><b>{g.hearts} of {MAX_HEARTS}</b></div>
                </div>
              </section>
              <div className="gm-tip"><b>Tip</b>{unit.tip[l % unit.tip.length]}</div>
            </div>
          </div>
        )}

        {phase === 'play' && (
          <>
            {/* the live chart takes the full width */}
            <div className="gm-wide">
              <section className="gm-panel">
                <div className="gm-panel-h">
                  <div><b>{fc ? 'Your call' : 'Live'}</b><span className="gm-muted"> · {symName}{fc ? ` · ${fc.side.toUpperCase()} ${fc.qty} × ${fc.price}¢` : ''}</span></div>
                  <ChartPicker prefs={g.prefs} secs={shownQ?.secs ?? secs} compact onChange={setPrefs} />
                </div>
                <div className="gm-board">
                  <div className="gm-pricebox">
                    <small>{symName} live</small>
                    <Price sym={sym} feed={feed} />
                    {fc && fc.q.lo != null && fc.q.hi == null && feed.price[sym] != null && (() => { const S = feed.price[sym]!, d = S - fc.q.lo!; return <span className={'gm-dist ' + (d > 0 ? 'win' : d < 0 ? 'loss' : 'neu')}>{money(Math.abs(d))} {d > 0 ? 'above' : d < 0 ? 'below' : 'on'} the line</span>; })()}
                    {!fc && isUD && <span className="gm-dist gm-muted">The line is set at the price when you buy</span>}
                  </div>
                  <Spark sym={sym} feed={feed} now={now} secs={shownQ?.secs ?? secs}
                    lo={fc ? fc.q.lo : ticket?.live?.lo ?? null} hi={fc ? fc.q.hi : ticket?.live?.hi ?? null} preview={!fc && isUD}
                    start={fc?.start ?? null} end={fc?.end ?? null} frozen={false}
                    chart={g.prefs.chart} candleMs={candleSecs(g.prefs, shownQ?.secs ?? secs) * 1000} others={others} />
                </div>
              </section>
            </div>

            {/* open calls: only when there are some */}
            {open.length > 0 && (
              <section className="gm-panel gm-openpanel">
                <div className="gm-panel-h"><div><b>Open calls</b><span className="gm-muted"> · {open.length}</span></div><small className="gm-muted">Tap one to follow it on the chart</small></div>
                <div className="gm-opens">
                  {open.map(c => {
                    const w = worth(c), pnl = w - c.price * c.qty, left = Math.max(0, c.end - now);
                    return (
                      <div key={c.id} className={'gm-open' + (focus === c.id ? ' focused' : '')} onClick={() => setFocus(c.id)} role="button" tabIndex={0}>
                        <Ring left={left} total={c.q.secs * 1000} small />
                        <div className="gm-open-txt">
                          <b><span className={'gm-chip ' + c.side}>{c.side.toUpperCase()}</span> {c.qty} × {c.price}¢ <em className="gm-x">{fmtX(c.price)}</em> · {GSYMS[c.q.sym].name}</b>
                          <span className="gm-muted" title={c.q.text}>{c.q.kind === 'range' ? `${money(c.q.lo)} – ${money(c.q.hi)}` : `Above ${money(c.q.lo)}`}</span>
                        </div>
                        <div className="gm-open-pnl"><small>Now</small><b className={pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'gm-muted'}>{signed(pnl)}</b></div>
                        <button className="gm-btn ghost sm" title="Sell at the current bid price" onClick={e => { e.stopPropagation(); cashOut(c); }}>Cash out{focus === c.id && <span className="key">C</span>}</button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* history chart: the bigger picture, full width under the open calls */}
            <section className="gm-panel gm-histpanel">
              <div className="gm-panel-h">
                <div><b>Chart history</b><span className="gm-muted"> · {symName}</span></div>
                <div className="gm-seg" role="radiogroup" aria-label="History timeframe">
                  {HIST_TFS.map(t => <button key={t.k} role="radio" aria-checked={g.prefs.histTf === t.k} className={g.prefs.histTf === t.k ? 'on' : ''} onClick={() => { sfx('tap'); setPrefs({ histTf: t.k }); }}>{t.k}</button>)}
                </div>
              </div>
              <div className="gm-board"><HistoryChart sym={sym} feed={feed} tf={g.prefs.histTf} chart={g.prefs.chart === 'ha' ? 'ha' : 'candles'} lines={histLines} /></div>
            </section>
          </>
        )}

        {phase === 'done' && (
          <div className="gm-done">
            <Confetti />
            <h2>Lesson complete!</h2>
            <div className="gm-bigstars">{[1, 2, 3].map(i => <span key={i} className={i <= stars ? 'on' : ''} style={{ animationDelay: `${i * 0.18}s` }}><GIcon n="star" size={54} /></span>)}</div>
            <div className="gm-sum">
              <div className="neu"><small>Total XP</small><b>{tally.xp}</b></div>
              <div className={tally.wins / ROUNDS >= 0.5 ? 'win' : 'loss'}><small>Accuracy</small><b>{Math.round((tally.wins / ROUNDS) * 100)}%</b></div>
              <div className={tally.pnl > 0 ? 'win' : tally.pnl < 0 ? 'loss' : 'neu'}><small>Points</small><b>{signed(tally.pnl)}</b></div>
            </div>
            <button className="gm-btn big go" onClick={onExit}>Continue <span className="key">Enter</span></button>
          </div>
        )}

        {phase === 'failed' && (
          <div className="gm-done">
            <div className="gm-mascot loss-bg"><GIcon n="heart" size={44} /></div>
            <h2>Out of hearts</h2>
            <p className="gm-muted">A heart comes back every 20 minutes, or refill them with points from the path screen. The lesson stays open for another try.</p>
            <button className="gm-btn big" onClick={onExit}>Back to the path</button>
          </div>
        )}

        {phase !== 'intro' && <CallHistory log={g.log} run={run} />}
      </div>

      {/* the dock: everything for the next call in one place, fixed to the bottom */}
      {phase === 'play' && (
        <div className="gm-dock" role="region" aria-label="Place a call">
          {canBuy && q && ticket ? (
            <>
              <div className="gm-dock-bar" aria-hidden="true"><i className="win" style={{ width: `${chance}%` }} /><i className="loss" style={{ width: `${100 - chance}%` }} /></div>
              <div className="gm-dock-in">
                <div className="gm-dock-q">
                  <small>Call {Math.min(placed + 1, ROUNDS)} of {ROUNDS} · {GSYMS[q.sym].name} · {durShort(q.secs)}{fc && <button className="gm-link" onClick={() => setFocus(null)}>Chart follows your open call · show new call</button>}</small>
                  <b>{q.text}</b>
                  <span className="gm-dock-chance" title="The chance comes from live volatility and momentum. A small spread is added to each price, so YES + NO cost a little over 100¢. A winning contract pays 100 ÷ its price.">
                    Market chance <span className="win">YES {chance}%</span> · <span className="loss">NO {100 - chance}%</span>
                  </span>
                </div>
                <div className="gm-dock-sides">
                  {(['yes', 'no'] as const).map(side => {
                    const c = side === 'yes' ? yesC : noC, cost = c * qty, ok = cost <= g.points && ticket.S != null;
                    const lbl = q.kind === 'range' ? (side === 'yes' ? 'Inside' : 'Outside') : q.kind === 'updown' ? (side === 'yes' ? 'Higher' : 'Lower') : (side === 'yes' ? 'Above' : 'Below');
                    return (
                      <button key={side} className={'gm-dock-btn ' + side} disabled={!ok} title={ok ? undefined : 'Not enough points for this size'} onClick={() => buy(side)}>
                        <span className="top"><span className="lbl">{side === 'yes' ? '▲' : '▼'} {lbl}</span><span className="key">{side === 'yes' ? 'Y' : 'N'}</span></span>
                        <span className="mid"><b className="x">{fmtX(c)}</b><span className="c">{c}¢</span></span>
                        <span className="pay">Cost {cost} · wins +{(100 - c) * qty}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="gm-dock-ctl">
                  <div className="gm-ctl"><small>Contracts</small><div className="gm-seg">{[1, 5, 10].map(n => <button key={n} className={qty === n ? 'on' : ''} onClick={() => { sfx('tap'); setQty(n); }}>{n}</button>)}</div></div>
                  <button className="gm-link" onClick={() => { sfx('tap'); newQuestion(); }}>↻ New question</button>
                </div>
              </div>
            </>
          ) : (
            <div className="gm-dock-in wait">
              <p className="gm-waiting">{placed >= ROUNDS ? `All ${ROUNDS} calls placed. Waiting for ${open.length} to finish…` : g.hearts <= 0 ? 'Out of hearts: no new calls. Your open calls still finish.' : q ? '…' : 'Loading prices…'}</p>
            </div>
          )}
        </div>
      )}

      {/* results pop up in the corner, so you can keep trading */}
      <div className="gm-toasts" aria-live="polite">
        {toasts.map(r => {
          const tone = r.pnl > 0 ? 'win' : r.pnl < 0 ? 'loss' : 'neu', nm = GSYMS[r.q.sym].name;
          const where = r.result === 'cashout' ? `Sold at the live price, ${nm} at ${money(r.final)}.`
            : `${nm} ended at ${money(r.final)}, ${r.q.kind === 'range' ? (r.final > r.q.lo! && r.final < r.q.hi! ? 'inside' : 'outside') + ` ${money(r.q.lo)}–${money(r.q.hi)}` : (r.final > r.q.lo! ? 'above' : r.final < r.q.lo! ? 'below' : 'on') + ` ${money(r.q.lo)}`}.`;
          return (
            <div key={r.id} className={'gm-toast ' + tone}>
              <div className="gm-sheet-ic"><GIcon n={tone === 'win' ? 'check' : tone === 'loss' ? 'x' : 'coin'} size={22} /></div>
              <div className="gm-toast-txt">
                <b>{r.headline}</b>
                <span>{where}</span>
                <span className="gm-sheet-chips"><em className={tone}>{signed(r.pnl)} points</em>{r.xp > 0 && <em className="neu">+{r.xp} XP</em>}{tone === 'loss' && <em className="loss">−1 heart</em>}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- call history ---------- */

const RESULT_LABEL: Record<Call['result'], string> = { win: 'Won', loss: 'Lost', push: 'Tie', cashout: 'Cashed out' };
const hms = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Every call, newest first: this attempt at the lesson, or every call you have made. */
function CallHistory({ log, run }: { log: Call[]; run: number }) {
  const [all, setAll] = useState(false), [more, setMore] = useState(false);
  const rows = all ? log : log.filter(c => c.run === run);
  const net = rows.reduce((a, c) => a + c.pnl, 0), wins = rows.filter(c => c.pnl > 0).length;
  const shown = more ? rows : rows.slice(0, 3);   // the latest three, the rest on request
  if (!log.length) return null;                   // nothing to show before the very first call settles
  return (
    <section className="gm-panel gm-history">
      <div className="gm-panel-h">
        <div><b>Call history</b><span className="gm-muted"> · {rows.length} call{rows.length === 1 ? '' : 's'} · {wins} won · </span><b className={net > 0 ? 'win' : net < 0 ? 'loss' : 'gm-muted'}>{signed(net)} points</b></div>
        <div className="gm-seg" role="radiogroup" aria-label="Which calls">
          <button role="radio" aria-checked={!all} className={!all ? 'on' : ''} onClick={() => setAll(false)}>This lesson</button>
          <button role="radio" aria-checked={all} className={all ? 'on' : ''} onClick={() => setAll(true)}>All calls</button>
        </div>
      </div>
      {rows.length === 0 ? <p className="gm-waiting">No finished calls yet. They appear here as they settle.</p> : (
        <div className="gm-tablewrap">
          <table className="gm-table">
            <thead><tr><th>Time</th><th>Market</th><th>Call</th><th>Side</th><th>Size</th><th>Length</th><th>Settled at</th><th>Result</th><th className="r">Points</th><th className="r">XP</th></tr></thead>
            <tbody>
              {shown.map((c, i) => (
                <tr key={c.ts + '-' + i}>
                  <td className="gm-muted">{hms(c.ts)}</td>
                  <td>{GSYMS[c.sym].name}</td>
                  <td className="gm-callq" title={c.text}>{c.text}</td>
                  <td><span className={'gm-chip ' + c.side}>{c.side.toUpperCase()}</span></td>
                  <td>{c.qty} × {c.price}¢ <span className="gm-muted">{fmtX(c.price)}</span></td>
                  <td className="gm-muted">{c.secs ? durShort(c.secs) : '—'}</td>
                  <td>{c.final != null ? money(c.final) : '—'}</td>
                  <td><span className={'gm-res ' + (c.pnl > 0 ? 'win' : c.pnl < 0 ? 'loss' : 'neu')}>{RESULT_LABEL[c.result]}</span></td>
                  <td className={'r ' + (c.pnl > 0 ? 'win' : c.pnl < 0 ? 'loss' : 'gm-muted')}><b>{signed(c.pnl)}</b></td>
                  <td className="r gm-muted">{c.xp ? `+${c.xp}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 3 && <button className="gm-link gm-more" onClick={() => setMore(m => !m)}>{more ? 'Show fewer' : `Show all ${rows.length} calls`}</button>}
        </div>
      )}
    </section>
  );
}
