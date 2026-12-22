'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  GSYMS, HEART_MS, LESSONS, MAX_HEARTS, QTYS, QUESTS, ROUNDS, UNITS,
  DURATIONS, GAME_KEY, callSecs, durLong, durShort, clearSnap, freshGame, lessonId, lessonSlug, levelOf, loadGame, loadSnap, parseSlug, saveGame, tick, today, unlocked,
  type DurPref, type GSym, type GameState, type Prefs,
} from '@/lib/game';
import { useGameFeed, type Feed } from '@/lib/gameFeed';
import { ChartPicker, GIcon, KIND_LABEL, mmss, money, pts, setSound, sfx, signed, trend, useNow } from './ui';
import { Lesson } from './Lesson';
import { CourseLesson } from './CourseLesson';
import { COURSE, cLessonIndex, courseUnlocked } from '@/lib/course';
import { closeRun, getRun, openRun, setRunAt } from '@/lib/runs';

// Three colours only: win (Duolingo green), loss (candle red), neutral (gold). Everything else is grey.

const HEART_REFILL_COST = 300;   // points to refill hearts
const DAILY_REFILL = 500;        // free points once a day when you are nearly broke

/* ---------- the app ---------- */

export default function GameApp({ user }: { user: string }) {
  const feed = useGameFeed();
  const [g, setG] = useState<GameState | null>(null);
  const [play, setPlay] = useState<{ u: number; l: number; token: string } | null>(null);
  const [course, setCourse] = useState<{ li: number; step: number; token: string } | null>(null);
  const gRef = useRef(g); gRef.current = g;

  // The open lesson is kept in the address bar as a private token (?run=Qm3x…), so a reload opens it again.
  // The link never names the lesson or the call, and it only means something on this device: a typed, guessed or old
  // readable link (?lesson=u1-4, ?course=c1-2&step=3) opens the path, so a locked lesson cannot be reached by editing the URL.
  useEffect(() => {
    const gs = loadGame(); setG(gs);
    const fromUrl = (st: GameState) => {
      const token = new URLSearchParams(window.location.search).get('run'), rec = getRun(token);
      if (!rec || !token) return { play: null, course: null };
      if (rec.k === 'lesson') {
        const w = parseSlug(rec.id);
        if (w && unlocked(st, w.u, w.l) && (st.hearts > 0 || loadSnap(w.u, w.l))) return { play: { ...w, token }, course: null };
      } else {
        const li = cLessonIndex(rec.id);
        if (li >= 0 && courseUnlocked(st.stars, li)) return { play: null, course: { li, step: Math.max(0, rec.at | 0), token } };
      }
      return { play: null, course: null };
    };
    const first = fromUrl(gs);
    setPlay(first.play); setCourse(first.course);
    if (!first.play && !first.course && window.location.search) setUrl(null);   // clear anything that did not open a run
    const onPop = () => { const n = fromUrl(gRef.current ?? gs); setPlay(n.play); setCourse(n.course); };
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop);
  }, []);
  const open = (u: number, l: number) => { clearSnap(); const token = openRun('lesson', lessonSlug(u, l)); setUrl(token, true); setPlay({ u, l, token }); };
  const close = () => { if (play) closeRun(play.token); clearSnap(); setUrl(null); setPlay(null); };
  const openCourse = (li: number) => {
    if (course) closeRun(course.token);
    const token = openRun('course', COURSE.lessons[li].id, 0); setUrl(token, true); setCourse({ li, step: 0, token }); window.scrollTo(0, 0);
  };
  const closeCourse = () => { if (course) closeRun(course.token); setUrl(null); setCourse(null); };
  // the step is noted from an effect, never from inside a state update (Next's router would update mid-render)
  const courseRef = useRef(course); courseRef.current = course;
  const courseStep = useCallback((step: number) => { const c = courseRef.current; if (c) setRunAt(c.token, step); }, []);
  useEffect(() => { if (g) { saveGame(g); setSound(g.prefs.sound); } }, [g]);
  // another tab changed the game (points, hearts, stars): take its version
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === GAME_KEY && e.newValue) setG(loadGame()); };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }, []);
  const now = useNow(1000);
  useEffect(() => { setG(s => (s ? tick(s, now) : s)); }, [now]);

  const update = useCallback((fn: (s: GameState) => GameState) => setG(s => (s ? fn(s) : s)), []);

  if (!g) return <div className="gm"><div className="gm-loading">Loading your path…</div></div>;

  return (
    <div className="gm">
      {course
        ? <CourseLesson key={course.token} li={course.li} startAt={course.step} g={g} feed={feed} update={update} onExit={closeCourse} onStep={courseStep}
            onNext={course.li + 1 < COURSE.lessons.length ? () => openCourse(course.li + 1) : null} />
        : play
        ? <Lesson key={play.token} u={play.u} l={play.l} g={g} update={update} feed={feed} onExit={close} token={play.token} />
        : <Home g={g} user={user} feed={feed} now={now} update={update} onStart={open} onCourse={openCourse} />}
    </div>
  );
}

/** Put a run's private token in the address bar (or clear it). Nothing readable goes in the URL. */
function setUrl(token: string | null, push = false) {
  const url = window.location.pathname + (token ? `?run=${token}` : '');
  if (url === window.location.pathname + window.location.search) return;
  if (push) window.history.pushState(null, '', url); else window.history.replaceState(null, '', url);
}

/* ---------- navbar pieces ---------- */

const FEED_LABEL = { connecting: 'Connecting…', futures: 'Live · Deribit perpetual', spot: 'Live · Coinbase spot', demo: 'Demo prices (feed blocked)' };

function Stats({ g, compact = false }: { g: GameState; compact?: boolean }) {
  const lit = g.lastDay === today();
  return (
    <div className={'gm-stats' + (compact ? ' compact' : '')}>
      {!compact && <span className={'gm-stat' + (lit ? ' neu' : ' off')} title={`${g.streak}-day streak. Finish a lesson every day to keep it.`}><GIcon n="flame" size={16} /><b>{g.streak}</b></span>}
      <span className="gm-stat" title="Points: stake them on calls"><GIcon n="coin" size={16} /><b>{pts(g.points)}</b></span>
      {!compact && <span className="gm-stat neu" title="XP from correct calls and finished lessons"><GIcon n="bolt" size={16} /><b>{pts(g.xp)}</b></span>}
      <span className="gm-stat loss" title={`${g.hearts} of ${MAX_HEARTS} hearts`}><GIcon n="heart" size={16} /><b>{g.hearts}</b></span>
    </div>
  );
}

function Ticker({ sym, feed }: { sym: GSym; feed: Feed }) {
  const p = feed.price[sym], dir = trend(feed.hist[sym], p);
  return <span className="gm-ticker"><small>{GSYMS[sym].name}</small><b className={dir}>{money(p)}</b></span>;
}

function TopBar({ g, feed }: { g: GameState; feed: Feed }) {
  return (
    <header className="gm-top">
      <div className="gm-top-in">
        <div className="gm-top-l">
          <Link href="/practice-trade" className="gm-iconbtn" title="Back to the trading screen" aria-label="Back to the trading screen"><GIcon n="back" /></Link>
          <span className="gm-brand"><span className="gm-mark"><GIcon n="trophy" size={16} /></span>Trade Quest</span>
        </div>
        <div className="gm-top-m">
          <div className="gm-tickers">
            <span className={'gm-live ' + feed.mode} title={FEED_LABEL[feed.mode]} />
            <Ticker sym="BTC" feed={feed} />
            <i className="gm-vr" />
            <Ticker sym="ETH" feed={feed} />
          </div>
        </div>
        <div className="gm-top-r"><Stats g={g} /></div>
      </div>
    </header>
  );
}

/* ---------- home: the path ---------- */

function Home({ g, user, feed, now, update, onStart, onCourse }: {
  g: GameState; user: string; feed: Feed; now: number;
  update: (fn: (s: GameState) => GameState) => void; onStart: (u: number, l: number) => void; onCourse: (li: number) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const lvl = levelOf(g.xp);
  const acc = g.calls ? Math.round((g.wins / g.calls) * 100) : 0;
  const canRefill = g.points < 100 && g.refillDay !== today();
  const nextHeart = g.hearts < MAX_HEARTS ? HEART_MS - (now - g.heartsAt) : 0;

  // first unlocked lesson without stars: where the "Start" bubble goes
  let cur: string | null = null;
  outer: for (let u = 0; u < UNITS.length; u++) for (let l = 0; l < LESSONS; l++) if (!g.stars[lessonId(u, l)] && unlocked(g, u, l)) { cur = lessonId(u, l); break outer; }

  return (
    <>
      <TopBar g={g} feed={feed} />

      <div className="gm-home">
        <main className="gm-path">
          <CoursePath g={g} onCourse={onCourse} />
          {UNITS.map((unit, u) => {
            const secs = callSecs(unit, g.prefs);
            const doneN = Array.from({ length: LESSONS }, (_, l) => g.stars[lessonId(u, l)] ?? 0).filter(Boolean).length;
            return (
              <section key={unit.id} className="gm-unit">
                <div className={'gm-banner' + (doneN === LESSONS ? ' complete' : '')}>
                  <div className="gm-banner-txt">
                    <small>Unit {u + 1} · {KIND_LABEL[unit.kind]} · {durShort(secs)} calls</small>
                    <b>{unit.title}</b>
                    <span>{unit.sub}</span>
                  </div>
                  <div className="gm-banner-prog" title={`${doneN} of ${LESSONS} lessons done`}>
                    <b>{doneN}/{LESSONS}</b>
                    <div className="gm-bar sm"><i style={{ width: `${(doneN / LESSONS) * 100}%` }} /></div>
                  </div>
                </div>
                <div className="gm-nodes">
                  {Array.from({ length: LESSONS }, (_, l) => {
                    const id = lessonId(u, l), st = g.stars[id] ?? 0, ok = unlocked(g, u, l), isCur = id === cur;
                    const x = Math.round(Math.sin((l + u * 2) * 1.1) * 70);
                    return (
                      <div key={id} className="gm-node-wrap" style={{ transform: `translateX(${x}px)`, zIndex: open === id ? 10 : 1 }}>
                        {isCur && open !== id && <div className="gm-bubble">START</div>}
                        <button
                          className={'gm-node' + (st ? ' done' : isCur ? ' cur' : ok ? ' open' : ' locked')}
                          onClick={() => { sfx('tap'); setOpen(open === id ? null : id); }}
                          aria-label={`Unit ${u + 1} lesson ${l + 1}`}
                        >
                          <GIcon n={!ok ? 'lock' : st ? 'check' : l === LESSONS - 1 ? 'trophy' : 'star'} size={!ok ? 22 : 28} />
                        </button>
                        {st > 0 && <div className="gm-node-stars">{[1, 2, 3].map(i => <span key={i} className={i <= st ? 'on' : ''}><GIcon n="star" size={12} /></span>)}</div>}
                        {open === id && (
                          <div className="gm-pop">
                            <small>Lesson {l + 1} of {LESSONS}</small>
                            <b>{unit.title}</b>
                            <span>{ROUNDS} calls · {durLong(secs)} each</span>
                            {!ok ? <em><GIcon n="lock" size={14} /> Finish the lesson before this one to unlock it.</em>
                              : g.hearts <= 0 ? <em><GIcon n="heart" size={14} /> Out of hearts. Next one in {mmss(nextHeart)}.</em>
                              : <button className="gm-btn go" onClick={() => { setOpen(null); onStart(u, l); }}>{st ? 'Practice again' : 'Start lesson'}</button>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <p className="gm-fine">Points, XP and hearts are a game. Contract prices come from a simple random-walk estimate on live prices: a teaching aid, not a forecast or advice. No real orders are placed.</p>
        </main>

        <aside className="gm-side">
          <div className="gm-card">
            <div className="gm-me">
              <span className="gm-avatar">{user.slice(0, 1).toUpperCase()}</span>
              <div><b>{user}</b><small>Level {lvl.lvl} trader</small></div>
            </div>
            <div className="gm-bar"><i style={{ width: `${(lvl.into / lvl.need) * 100}%` }} /></div>
            <small className="gm-muted">{lvl.into} / {lvl.need} XP to level {lvl.lvl + 1}</small>
            <div className="gm-kpis">
              <div><b>{g.calls}</b><small>Calls</small></div>
              <div><b className={g.calls ? (acc >= 50 ? 'win' : 'loss') : ''}>{acc}%</b><small>Win rate</small></div>
              <div><b>{g.bestCombo}</b><small>Best combo</small></div>
            </div>
          </div>

          <Settings prefs={g.prefs} onChange={p => update(st => ({ ...st, prefs: { ...st.prefs, ...p } }))} />

          {(g.hearts < MAX_HEARTS || canRefill) && (
            <div className="gm-card">
              <div className="gm-card-h"><h4>Refills</h4>{nextHeart > 0 && <small className="gm-muted">Next heart in {mmss(nextHeart)}</small>}</div>
              {g.hearts < MAX_HEARTS && (
                <button className="gm-btn ghost" disabled={g.points < HEART_REFILL_COST}
                  onClick={() => update(s => ({ ...s, hearts: MAX_HEARTS, heartsAt: Date.now(), points: s.points - HEART_REFILL_COST }))}>
                  <span className="loss"><GIcon n="heart" size={15} /></span> Refill hearts <span className="gm-cost"><GIcon n="coin" size={14} />{HEART_REFILL_COST}</span>
                </button>
              )}
              {canRefill && (
                <button className="gm-btn ghost" onClick={() => update(s => ({ ...s, points: s.points + DAILY_REFILL, refillDay: today() }))}>
                  <span className="neu"><GIcon n="coin" size={15} /></span> Claim daily {DAILY_REFILL} points
                </button>
              )}
            </div>
          )}

          <div className="gm-card">
            <h4>Daily quests</h4>
            {QUESTS.map(q => {
              const v = Math.min(q.goal, g.quest[q.k]), done = v >= q.goal;
              return (
                <div key={q.k} className={'gm-quest' + (done ? ' done' : '')}>
                  <span className="gm-quest-ic"><GIcon n={done ? 'check' : 'target'} size={16} /></span>
                  <div><b>{q.label}</b><div className="gm-bar sm"><i style={{ width: `${(v / q.goal) * 100}%` }} /></div></div>
                  <small>{v}/{q.goal}</small>
                </div>
              );
            })}
          </div>

          <div className="gm-card">
            <h4>How it works</h4>
            <ul className="gm-how">
              <li><b>Pick YES or NO</b> on a short BTC-PERP or ETH-PERP question.</li>
              <li><b>Price = chance.</b> A 30¢ contract costs 30 points and pays 100 if it wins.</li>
              <li><b className="win">Right call:</b> points back plus +10 XP, more for a combo.</li>
              <li><b className="loss">Wrong call:</b> lose your stake and a heart.</li>
              <li><b className="neu">Cash out</b> any time at the live price.</li>
            </ul>
          </div>

          {g.log.length > 0 && (
            <div className="gm-card">
              <h4>Recent calls</h4>
              <div className="gm-log">
                {g.log.slice(0, 8).map((c, i) => (
                  <div key={i} className="gm-logrow">
                    <span className={'gm-chip ' + c.side}>{c.side.toUpperCase()}</span>
                    <span className="gm-logtxt" title={c.text}>{GSYMS[c.sym].name} · {c.qty} × {c.price}¢</span>
                    <b className={c.pnl > 0 ? 'win' : c.pnl < 0 ? 'loss' : 'gm-muted'}>{signed(c.pnl)}</b>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="gm-foot">
            <span className="gm-feed"><span className={'gm-live ' + feed.mode} />{FEED_LABEL[feed.mode]}</span>
            <ResetLink onReset={() => update(() => freshGame())} />
          </div>
        </aside>
      </div>
    </>
  );
}

const DUR_OPTS: { v: DurPref; label: string }[] = [{ v: 'auto', label: 'Auto' }, ...DURATIONS.map(d => ({ v: d as DurPref, label: durShort(d) }))];

/** The player's choices, set before a lesson starts. Saved with the game. */
function Settings({ prefs, onChange }: { prefs: Prefs; onChange: (p: Partial<Prefs>) => void }) {
  return (
    <div className="gm-card gm-settings">
      <h4>Game settings</h4>
      <div className="gm-set">
        <div className="gm-set-h"><b>Call length</b><small className="gm-muted">{prefs.secs === 'auto' ? 'Each unit’s own length' : `Every call lasts ${durLong(prefs.secs)}`}</small></div>
        <div className="gm-seg full" role="radiogroup" aria-label="Call length">
          {DUR_OPTS.map(o => <button key={o.v} role="radio" aria-checked={prefs.secs === o.v} className={prefs.secs === o.v ? 'on' : ''} onClick={() => { sfx('tap'); onChange({ secs: o.v }); }}>{o.label}</button>)}
        </div>
      </div>
      <div className="gm-set">
        <div className="gm-set-h"><b>Chart</b><small className="gm-muted">{prefs.chart === 'line' ? 'A price line' : `${prefs.chart === 'ha' ? 'Heikin Ashi' : 'Candles'}, ${prefs.candle === 'auto' ? 'sized to the call length' : `${durShort(prefs.candle)} each`}`}</small></div>
        <ChartPicker prefs={prefs} onChange={onChange} />
      </div>
      <div className="gm-set row">
        <div className="gm-set-h"><b>Contracts</b><small className="gm-muted">Starting size for each call</small></div>
        <div className="gm-seg" role="radiogroup" aria-label="Default contracts">
          {QTYS.map(n => <button key={n} role="radio" aria-checked={prefs.qty === n} className={prefs.qty === n ? 'on' : ''} onClick={() => { sfx('tap'); onChange({ qty: n }); }}>{n}</button>)}
        </div>
      </div>
      <div className="gm-set row">
        <div className="gm-set-h"><b>Sound</b><small className="gm-muted">Win, loss and button sounds</small></div>
        <button className={'gm-switch' + (prefs.sound ? ' on' : '')} role="switch" aria-checked={prefs.sound} aria-label="Sound" onClick={() => onChange({ sound: !prefs.sound })}><i /></button>
      </div>
    </div>
  );
}

/** Asks twice by text, not with a browser dialog. */
function ResetLink({ onReset }: { onReset: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t); }, [armed]);
  return <button className={'gm-link' + (armed ? ' loss' : '')} onClick={() => { if (armed) { onReset(); setArmed(false); } else setArmed(true); }}>{armed ? 'Click again to reset' : 'Reset game'}</button>;
}


/* ---------- the beginner course, at the top of the path ---------- */

function CoursePath({ g, onCourse }: { g: GameState; onCourse: (li: number) => void }) {
  const done = COURSE.lessons.filter(x => g.stars[x.id]).length, n = COURSE.lessons.length;
  const cur = COURSE.lessons.findIndex((x, i) => !g.stars[x.id] && courseUnlocked(g.stars, i));
  const [collapsed, setCollapsed] = useState(done === n);
  return (
    <section className="gm-unit cz-unit">
      <div className={'gm-banner cz-banner' + (done === n ? ' complete' : '')}>
        <div className="gm-banner-txt">
          <small>Start here · Course 1 · {COURSE.level}</small>
          <b>{COURSE.title}</b>
          <span>{COURSE.blurb}</span>
        </div>
        <div className="gm-banner-prog">
          <b>{done}/{n}</b>
          <div className="gm-bar sm"><i style={{ width: `${(done / n) * 100}%` }} /></div>
          {done === n && <button className="gm-link" onClick={() => setCollapsed(c => !c)}>{collapsed ? 'Show' : 'Hide'}</button>}
        </div>
      </div>
      {!collapsed && (
        <div className="cz-list">
          {COURSE.lessons.map((x, i) => {
            const st = g.stars[x.id] ?? 0, ok = courseUnlocked(g.stars, i), isCur = i === cur;
            return (
              <button key={x.id} className={'cz-item' + (st ? ' done' : isCur ? ' cur' : ok ? '' : ' locked')} disabled={!ok} onClick={() => { sfx('tap'); onCourse(i); }}>
                <span className="cz-item-ic"><GIcon n={!ok ? 'lock' : st ? 'check' : i === n - 1 ? 'trophy' : 'star'} size={20} /></span>
                <span className="cz-item-txt"><small>Lesson {i + 1} · {x.mins} min · {x.steps.length} steps</small><b>{x.title}</b><span>{x.sub}</span></span>
                <span className="cz-item-end">
                  {st ? <span className="cz-stars">{[1, 2, 3].map(k => <span key={k} className={k <= st ? 'on' : ''}><GIcon n="star" size={13} /></span>)}</span>
                    : isCur ? <span className="gm-btn go sm">{i === 0 ? 'Start' : 'Continue'}</span>
                    : !ok ? <small className="gm-muted">Locked</small> : null}
                </span>
              </button>
            );
          })}
          <p className="gm-fine">No hearts needed: mistakes come back until you get them right. Education only, not financial advice.</p>
        </div>
      )}
    </section>
  );
}
