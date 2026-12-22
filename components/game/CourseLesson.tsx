'use client';
// Plays one lesson of the beginner course: explain → try → check, Duolingo style.
// Wrong answers come back at the end of the lesson until they are right. Courses never cost hearts.
import { useEffect, useMemo, useState } from 'react';
import { COURSE, type Candle, type Step, type Visual } from '@/lib/course';
import { today, type GameState } from '@/lib/game';
import { priceAt, type Feed } from '@/lib/gameFeed';
import { Confetti, GIcon, money, pick, sfx } from './ui';

const RIGHT = ['Correct!', 'Nice!', 'Exactly!', 'You got it!', 'Great!'];
const usd = (v: number, d = 2) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

type Verdict = { ok: boolean; explain: string } | null;

export function CourseLesson({ li, g, feed, update, onExit, onNext, setStepUrl, startAt }: {
  li: number; g: GameState; feed: Feed; startAt: number;
  update: (fn: (s: GameState) => GameState) => void; onExit: () => void; onNext: (() => void) | null;
  setStepUrl: (step: number) => void;
}) {
  const lesson = COURSE.lessons[li];
  const [queue, setQueue] = useState<number[]>(() => lesson.steps.map((_, i) => i).slice(Math.min(startAt, lesson.steps.length - 1)));
  const [pos, setPos] = useState(0);
  const [verdict, setVerdict] = useState<Verdict>(null);
  const [answer, setAnswer] = useState<unknown>(null);          // what the step reports as the player's current answer
  const [mistakes, setMistakes] = useState(0);
  const [streak, setStreak] = useState(0);
  const [finished, setFinished] = useState<{ stars: number; xp: number } | null>(null);
  const [quit, setQuit] = useState(false);

  const si = queue[pos], step = lesson.steps[si];
  const firstPass = pos < lesson.steps.length - Math.min(startAt, lesson.steps.length - 1);
  const isRetry = !firstPass;
  const gradable = step && step.type !== 'info';
  const skipped = Math.min(startAt, lesson.steps.length - 1);   // steps already done before a reload
  const total = queue.length + skipped, at = pos + skipped;

  useEffect(() => { if (firstPass && si != null) setStepUrl(si); }, [si, firstPass, setStepUrl]);

  const check = (ok: boolean, explain: string) => {
    setVerdict({ ok, explain });
    if (ok) { sfx('win'); setStreak(s => s + 1); }
    else { sfx('loss'); setStreak(0); setMistakes(m => m + 1); setQueue(q => [...q, si]); }
  };

  const advance = () => {
    sfx('tap'); setVerdict(null); setAnswer(null);
    if (pos + 1 < queue.length) { setPos(pos + 1); return; }
    const gradableN = lesson.steps.filter(s => s.type !== 'info').length;
    const stars = mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1, xp = 10 + gradableN * 2 + (stars === 3 ? 10 : 0);
    setFinished({ stars, xp }); sfx('done');
    update(s => {
      const d = today(), y = new Date(); y.setDate(y.getDate() - 1);
      const st = s.lastDay === d ? s.streak : s.lastDay === y.toLocaleDateString('en-CA') ? s.streak + 1 : 1;
      return { ...s, xp: s.xp + xp, stars: { ...s.stars, [lesson.id]: Math.max(s.stars[lesson.id] ?? 0, stars) }, streak: st, lastDay: d, quest: { ...s.quest, xp: s.quest.xp + xp, lessons: s.quest.lessons + 1 } };
    });
  };

  // Enter = check / continue
  const [submit, setSubmit] = useState<(() => void) | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      if (finished) { onNext ? onNext() : onExit(); return; }
      if (verdict || step?.type === 'info') advance(); else submit?.();
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });

  if (finished) {
    return (
      <div className="gm-lesson">
        <div className="gm-stage">
          <div className="gm-done">
            <Confetti />
            <small className="neu">{COURSE.title} · Lesson {li + 1} of {COURSE.lessons.length}</small>
            <h2>{lesson.title}: done!</h2>
            <div className="gm-bigstars">{[1, 2, 3].map(i => <span key={i} className={i <= finished.stars ? 'on' : ''} style={{ animationDelay: `${i * 0.18}s` }}><GIcon n="star" size={54} /></span>)}</div>
            <div className="gm-sum">
              <div className="neu"><small>XP</small><b>+{finished.xp}</b></div>
              <div className={mistakes ? 'loss' : 'win'}><small>Mistakes</small><b>{mistakes}</b></div>
              <div className="win"><small>Steps</small><b>{lesson.steps.length}</b></div>
            </div>
            <div className="gm-row-btns">
              {onNext ? <button className="gm-btn big go" onClick={onNext}>Next lesson <span className="key">Enter</span></button>
                : <button className="gm-btn big go" onClick={onExit}>Start Unit 1 practice <span className="key">Enter</span></button>}
              <button className="gm-btn big ghostish" onClick={onExit}>Back to the path</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="gm-lesson cz">
      <header className="gm-top">
        <div className="gm-top-in lesson cz">
          <button className={'gm-iconbtn' + (quit ? ' warn' : '')} onClick={() => { if (!quit) { setQuit(true); setTimeout(() => setQuit(false), 3000); } else onExit(); }} aria-label="Leave the lesson">
            {quit ? <span className="gm-leave">Leave? Click again</span> : <GIcon n="x" />}
          </button>
          <div className="gm-bar cz" aria-label={`Step ${at + 1} of ${total}`}><i style={{ width: `${(at / total) * 100}%` }} /></div>
          {streak >= 3 && <span className="gm-combo"><GIcon n="flame" size={14} />{streak} in a row</span>}
          <span className="gm-muted cz-count">{at + 1}/{total}</span>
        </div>
      </header>

      <div className="gm-stage cz-stage">
        <div className="cz-crumb"><span className="neu">{COURSE.title}</span> · Lesson {li + 1}: {lesson.title}{isRetry && <em className="loss"> · Try it again</em>}</div>
        <StepView key={pos} step={step} feed={feed} locked={!!verdict} onAnswer={setAnswer} onCheck={check} setSubmit={setSubmit} />
      </div>

      <footer className={'cz-foot' + (verdict ? (verdict.ok ? ' win' : ' loss') : '')}>
        <div className="cz-foot-in">
          {verdict ? (
            <>
              <div className="cz-verdict">
                <span className="gm-sheet-ic"><GIcon n={verdict.ok ? 'check' : 'x'} size={24} /></span>
                <div><b>{verdict.ok ? pick(RIGHT) : 'Not quite'}</b><p>{verdict.explain}</p>{!verdict.ok && <small>This one comes back at the end.</small>}</div>
              </div>
              <button className={'gm-btn big ' + (verdict.ok ? 'go' : 'bad')} onClick={advance}>Continue <span className="key">Enter</span></button>
            </>
          ) : step.type === 'info' ? (
            <><span className="gm-muted">Read it, then carry on.</span><button className="gm-btn big go" onClick={advance}>Continue <span className="key">Enter</span></button></>
          ) : (
            <><button className="gm-link" onClick={() => check(false, explainOf(step))}>Skip</button>
              <button className="gm-btn big go" disabled={!gradable || answer == null || !submit} onClick={() => submit?.()}>Check <span className="key">Enter</span></button></>
          )}
        </div>
      </footer>
    </div>
  );
}

function explainOf(s: Step): string { return 'explain' in s ? s.explain : ''; }

/* ---------- one step ---------- */

function StepView({ step, feed, locked, onAnswer, onCheck, setSubmit }: {
  step: Step; feed: Feed; locked: boolean;
  onAnswer: (a: unknown) => void; onCheck: (ok: boolean, explain: string) => void; setSubmit: SetSubmit;
}) {
  const visual = step.visual ? <VisualView v={step.visual} feed={feed} /> : null;
  switch (step.type) {
    case 'info': return (
      <div className="cz-card info">
        <span className="cz-kind neu">Learn</span>
        <h2>{step.title}</h2>
        {step.body.map((p, i) => <p key={i}>{p}</p>)}
        {visual}
        {step.bullets && <ul className="cz-bullets">{step.bullets.map((b, i) => <li key={i}><GIcon n="check" size={14} />{b}</li>)}</ul>}
      </div>
    );
    case 'mc': return <Choice prompt={step.prompt} options={step.options} answer={step.answer} explain={step.explain} visual={visual} {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'tf': return <Choice prompt={step.prompt} options={['True', 'False']} answer={step.answer ? 0 : 1} explain={step.explain} visual={visual} keepOrder kind="True or false" {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'live': return <LiveChoice step={step} feed={feed} {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'livedir': return <LiveDir step={step} feed={feed} {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'match': return <Match step={step} {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'order': return <Order step={step} {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'pnl': return <Pnl step={step} {...{ locked, onAnswer, onCheck, setSubmit }} />;
    case 'risk': return <Risk step={step} {...{ locked, onAnswer, onCheck, setSubmit }} />;
  }
}

type SetSubmit = React.Dispatch<React.SetStateAction<(() => void) | null>>;
interface Ctl { locked: boolean; onAnswer: (a: unknown) => void; onCheck: (ok: boolean, explain: string) => void; setSubmit: SetSubmit }

/** Registers the Check action for the current answer. */
function useSubmit(setSubmit: Ctl['setSubmit'], ready: boolean, fn: () => void, deps: unknown[]) {
  useEffect(() => { setSubmit(ready ? () => fn : null); return () => setSubmit(null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ready, ...deps]);
}

function Choice({ prompt, options, answer, explain, visual, keepOrder = false, kind = 'Choose one', locked, onAnswer, onCheck, setSubmit }: Ctl & {
  prompt: string; options: string[]; answer: number; explain: string; visual?: React.ReactNode; keepOrder?: boolean; kind?: string;
}) {
  const order = useMemo(() => (keepOrder ? options.map((_, i) => i) : shuffle(options.map((_, i) => i))), [options, keepOrder]);
  const [sel, setSel] = useState<number | null>(null);
  useSubmit(setSubmit, sel != null && !locked, () => onCheck(sel === answer, explain), [sel, locked]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { const n = +e.key; if (!locked && n >= 1 && n <= order.length) { setSel(order[n - 1]); onAnswer(order[n - 1]); sfx('tap'); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [order, locked, onAnswer]);
  return (
    <div className="cz-card">
      <span className="cz-kind">{kind}</span>
      <h2>{prompt}</h2>
      {visual}
      <div className={'cz-opts' + (options.length === 2 ? ' two' : '')}>
        {order.map((oi, n) => {
          const state = locked ? (oi === answer ? ' right' : oi === sel ? ' wrong' : ' dim') : sel === oi ? ' sel' : '';
          return (
            <button key={oi} className={'cz-opt' + state} disabled={locked} onClick={() => { sfx('tap'); setSel(oi); onAnswer(oi); }}>
              <span className="cz-n">{n + 1}</span>{options[oi]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LiveChoice({ step, feed, ...c }: Ctl & { step: Extract<Step, { type: 'live' }>; feed: Feed }) {
  const p = feed.price.BTC;
  const [q, setQ] = useState(() => (p != null ? step.make(p) : null));
  useEffect(() => { if (!q && p != null) setQ(step.make(p)); }, [q, p, step]);   // built once, when the first live price arrives
  if (!q) return <div className="cz-card"><h2>Waiting for the live BTC-PERP price…</h2></div>;
  return <Choice {...c} prompt={q.prompt} options={q.options} answer={q.answer} explain={q.explain} kind="Live market" visual={<VisualView v={{ kind: 'live', secs: 120 }} feed={feed} />} />;
}

function LiveDir({ step, feed, locked, onAnswer, onCheck, setSubmit }: Ctl & { step: Extract<Step, { type: 'livedir' }>; feed: Feed }) {
  const [sel, setSel] = useState<number | null>(null);
  const h = feed.hist.BTC, nowP = feed.price.BTC, then = priceAt(h, Date.now() - step.secs * 1000);
  useSubmit(setSubmit, sel != null && !locked, () => {
    const up = nowP != null && then != null ? nowP >= then : true;
    const d = nowP != null && then != null ? nowP - then : 0;
    onCheck((sel === 0) === up, `${step.secs}s ago BTC-PERP was ${money(then)}; now it is ${money(nowP)}: ${d >= 0 ? 'up' : 'down'} ${usd(Math.abs(d))}. ${step.explain}`);
  }, [sel, locked, nowP, then]);
  return (
    <div className="cz-card">
      <span className="cz-kind">Live market</span>
      <h2>{step.prompt}</h2>
      <VisualView v={{ kind: 'live', secs: step.secs }} feed={feed} />
      <div className="cz-opts two">
        {['▲ Higher', '▼ Lower'].map((t, i) => (
          <button key={i} className={'cz-opt big ' + (i ? 'lossish' : 'winish') + (sel === i ? ' sel' : '')} disabled={locked} onClick={() => { sfx('tap'); setSel(i); onAnswer(i); }}>{t}</button>
        ))}
      </div>
    </div>
  );
}

function Match({ step, locked, onAnswer, onCheck, setSubmit }: Ctl & { step: Extract<Step, { type: 'match' }> }) {
  const lefts = useMemo(() => shuffle(step.pairs.map((_, i) => i)), [step]);
  const rights = useMemo(() => shuffle(step.pairs.map((_, i) => i)), [step]);
  const [done, setDone] = useState<number[]>([]);
  const [pickL, setPickL] = useState<number | null>(null);
  const [bad, setBad] = useState<number | null>(null);
  const [errs, setErrs] = useState(0);
  const all = done.length === step.pairs.length;
  useEffect(() => { if (all) onAnswer(true); }, [all, onAnswer]);
  useSubmit(setSubmit, all && !locked, () => onCheck(errs === 0, errs ? `You matched them all, with ${errs} wrong try${errs > 1 ? 's' : ''}. ${step.explain}` : step.explain), [all, locked, errs]);
  const tryR = (r: number) => {
    if (pickL == null || locked) return;
    if (r === pickL) { sfx('win'); setDone(d => [...d, r]); setPickL(null); }
    else { sfx('loss'); setErrs(e => e + 1); setBad(r); setTimeout(() => setBad(null), 500); }
  };
  return (
    <div className="cz-card">
      <span className="cz-kind">Match the pairs</span>
      <h2>{step.prompt}</h2>
      <div className="cz-match">
        <div>{lefts.map(i => <button key={i} disabled={done.includes(i) || locked} className={'cz-opt' + (done.includes(i) ? ' right' : pickL === i ? ' sel' : '')} onClick={() => { sfx('tap'); setPickL(i); }}>{step.pairs[i][0]}</button>)}</div>
        <div>{rights.map(i => <button key={i} disabled={done.includes(i) || locked} className={'cz-opt' + (done.includes(i) ? ' right' : bad === i ? ' wrong shake' : '')} onClick={() => tryR(i)}>{step.pairs[i][1]}</button>)}</div>
      </div>
      <p className="gm-muted cz-hint">Pick a word on the left, then its meaning on the right.</p>
    </div>
  );
}

function Order({ step, locked, onAnswer, onCheck, setSubmit }: Ctl & { step: Extract<Step, { type: 'order' }> }) {
  const pool = useMemo(() => { let s = shuffle(step.items.map((_, i) => i)); while (s.every((v, i) => v === i)) s = shuffle(s); return s; }, [step]);
  const [seq, setSeq] = useState<number[]>([]);
  const full = seq.length === step.items.length;
  useEffect(() => { onAnswer(full ? seq : null); }, [full, seq, onAnswer]);
  useSubmit(setSubmit, full && !locked, () => onCheck(seq.every((v, i) => v === i), step.explain + (seq.every((v, i) => v === i) ? '' : ' Right order: ' + step.items.join(' → ') + '.')), [full, locked, seq]);
  return (
    <div className="cz-card">
      <span className="cz-kind">Put in order</span>
      <h2>{step.prompt}</h2>
      <ol className="cz-seq">
        {step.items.map((_, n) => {
          const v = seq[n];
          return <li key={n} className={v == null ? 'empty' : locked ? (v === n ? 'right' : 'wrong') : ''} onClick={() => { if (v != null && !locked) { sfx('tap'); setSeq(seq.filter(x => x !== v)); } }}>
            <span className="cz-n">{n + 1}</span>{v != null ? step.items[v] : 'Tap a card below'}
          </li>;
        })}
      </ol>
      <div className="cz-pool">
        {pool.map(i => <button key={i} className="cz-opt" disabled={seq.includes(i) || locked} onClick={() => { sfx('tap'); setSeq([...seq, i]); }}>{step.items[i]}</button>)}
      </div>
    </div>
  );
}

function Pnl({ step, locked, onAnswer, onCheck, setSubmit }: Ctl & { step: Extract<Step, { type: 'pnl' }> }) {
  const [exit, setExit] = useState(step.entry);
  const pnl = (step.side === 'long' ? exit - step.entry : step.entry - exit) * step.size;
  const moved = exit !== step.entry;
  useEffect(() => { onAnswer(moved ? exit : null); }, [moved, exit, onAnswer]);
  useSubmit(setSubmit, moved && !locked, () => onCheck(Math.abs(pnl - step.target) < 1e-6, Math.abs(pnl - step.target) < 1e-6 ? step.explain : `Your exit made ${pnl >= 0 ? '+' : '−'}${usd(Math.abs(pnl))}, not +${usd(step.target)}. ${step.explain}`), [moved, locked, pnl]);
  const f = (v: number) => ((v - step.min) / (step.max - step.min)) * 100;
  const tone = pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'neu';
  return (
    <div className="cz-card">
      <span className="cz-kind">Try it</span>
      <h2>{step.prompt}</h2>
      <div className="cz-pnl">
        <div className="cz-pnl-head">
          <div><small>Position</small><b className={step.side === 'long' ? 'win' : 'loss'}>{step.side === 'long' ? 'LONG ▲' : 'SHORT ▼'} {step.size} BTC</b></div>
          <div><small>Entry</small><b>{usd(step.entry, 0)}</b></div>
          <div><small>Exit</small><b>{usd(exit, 0)}</b></div>
          <div><small>Profit / loss</small><b className={tone}>{pnl >= 0 ? '+' : '−'}{usd(Math.abs(pnl))}</b></div>
        </div>
        <div className="cz-track">
          <span className="cz-entry" style={{ left: `${f(step.entry)}%` }}>Entry</span>
          <i className={'cz-fill ' + tone} style={{ left: `${Math.min(f(step.entry), f(exit))}%`, width: `${Math.abs(f(exit) - f(step.entry))}%` }} />
          <input type="range" min={step.min} max={step.max} step={step.step} value={exit} disabled={locked} onChange={e => setExit(+e.target.value)} aria-label="Exit price" />
        </div>
        <div className="cz-scale"><span>{usd(step.min, 0)}</span><span>{usd(step.max, 0)}</span></div>
        <p className="gm-muted cz-hint">({step.side === 'long' ? 'exit − entry' : 'entry − exit'}) × {step.size} = {pnl >= 0 ? '+' : '−'}{usd(Math.abs(pnl))}</p>
      </div>
    </div>
  );
}

function Risk({ step, locked, onAnswer, onCheck, setSubmit }: Ctl & { step: Extract<Step, { type: 'risk' }> }) {
  const [pct, setPct] = useState(5);
  const [touched, setTouched] = useState(false);
  useEffect(() => { onAnswer(touched ? pct : null); }, [touched, pct, onAnswer]);
  useSubmit(setSubmit, touched && !locked, () => onCheck(pct === step.target, pct === step.target ? step.explain : `That is ${pct}%. Set it to exactly ${step.target}%. ${step.explain}`), [touched, locked, pct]);
  const risk = step.account * pct / 100;
  const left = Array.from({ length: 10 }, (_, i) => step.account * Math.pow(1 - pct / 100, i + 1));
  const tone = pct <= 2 ? 'win' : pct <= 5 ? 'neu' : 'loss';
  return (
    <div className="cz-card">
      <span className="cz-kind">Try it</span>
      <h2>{step.prompt}</h2>
      <div className="cz-pnl">
        <div className="cz-pnl-head">
          <div><small>Account</small><b>{usd(step.account, 0)}</b></div>
          <div><small>Risk per trade</small><b className={tone}>{pct}%</b></div>
          <div><small>At risk</small><b className={tone}>{usd(risk)}</b></div>
          <div><small>After 10 losses</small><b className={tone}>{usd(left[9], 0)}</b></div>
        </div>
        <input className="cz-range" type="range" min={0.5} max={20} step={0.5} value={pct} disabled={locked} onChange={e => { setPct(+e.target.value); setTouched(true); }} aria-label="Risk per trade" />
        <div className="cz-bars" aria-label="Account after each loss in a row">
          {left.map((v, i) => <i key={i} className={tone} style={{ height: `${(v / step.account) * 100}%` }} title={`After ${i + 1} losses: ${usd(v, 0)}`} />)}
        </div>
        <p className="gm-muted cz-hint">Bars: your account after 1, 2, … 10 losing trades in a row.</p>
      </div>
    </div>
  );
}

/* ---------- pictures ---------- */

function VisualView({ v, feed }: { v: Visual; feed: Feed }) {
  switch (v.kind) {
    case 'cards': return <div className="cz-cards">{v.items.map((c, i) => <div key={i} className={'cz-mini ' + c.tone}><small>{c.title}</small><b>{c.text}</b></div>)}</div>;
    case 'flow': return <div className="cz-flow">{v.items.map((t, i) => <span key={i}>{t}</span>)}</div>;
    case 'book': return <Book v={v} />;
    case 'candles': return <Candles data={v.data} anatomy={v.anatomy} axis={v.axis} />;
    case 'bigline': return <BigLine dir={v.dir} />;
    case 'live': return <MiniLive feed={feed} secs={v.secs} />;
    case 'contract': return (
      <div className="cz-contract">
        <div className="cz-c win"><small>YES</small><b>{v.yes}¢</b><span>pays 100 if right · +{100 - v.yes}</span></div>
        <div className="cz-c loss"><small>NO</small><b>{100 - v.yes}¢</b><span>pays 100 if right · +{v.yes}</span></div>
        <div className="gm-odds-bar cz-wide"><i className="win" style={{ width: `${v.yes}%` }} /><i className="loss" style={{ width: `${100 - v.yes}%` }} /></div>
      </div>
    );
  }
}

function Book({ v }: { v: Extract<Visual, { kind: 'book' }> }) {
  const sizes = [0.8, 1.6, 0.5, 1.1, 2.3, 0.7];
  return (
    <div className="cz-book">
      <div className="cz-book-h"><span>Price</span><span>Size (BTC)</span></div>
      {v.asks.map((p, i) => <div key={'a' + i} className={'row ask' + (v.mark === 'ask' && i === v.asks.length - 1 ? ' hl' : '')}><span>{usd(p, 0)}</span><span>{sizes[i]}</span><i style={{ width: `${sizes[i] * 30}%` }} /></div>)}
      <div className={'cz-spread' + (v.mark === 'spread' ? ' hl' : '')}>Spread {usd(v.asks[v.asks.length - 1] - v.bids[0], 0)}{v.mark === 'spread' ? ' ← the gap' : ''}</div>
      {v.bids.map((p, i) => <div key={'b' + i} className={'row bid' + (v.mark === 'bid' && i === 0 ? ' hl' : '')}><span>{usd(p, 0)}</span><span>{sizes[i + 3]}</span><i style={{ width: `${sizes[i + 3] * 30}%` }} /></div>)}
      <div className="cz-book-legend"><span className="loss">Asks: sellers</span><span className="win">Bids: buyers</span></div>
    </div>
  );
}

function Candles({ data, anatomy, axis }: { data: Candle[]; anatomy?: boolean; axis?: boolean }) {
  const W = anatomy ? 340 : Math.max(220, data.length * 80), H = 200, pad = 18, left = axis ? 44 : 0;
  const mn = Math.min(...data.map(c => c.l)), mx = Math.max(...data.map(c => c.h));
  const y = (v: number) => pad + (1 - (v - mn) / (mx - mn)) * (H - pad * 2);
  const slot = (W - left) / data.length, cw = Math.min(46, slot * 0.5);
  const ticks = axis ? Array.from({ length: Math.floor(mx - mn) + 1 }, (_, i) => Math.ceil(mn) + i).filter(v => v % 2 === 0 || mx - mn < 8) : [];
  return (
    <svg className="cz-candles" viewBox={`0 0 ${W} ${H + (data.some(c => c.label) ? 22 : 0)}`} style={{ maxWidth: W }}>
      {ticks.map(v => <g key={v}><line x1={left} x2={W} y1={y(v)} y2={y(v)} className="gm-grid" /><text x={left - 6} y={y(v) + 4} textAnchor="end" className="cz-ax">${v}</text></g>)}
      {data.map((c, i) => {
        const cx = left + slot * (i + 0.5), up = c.c >= c.o, top = y(Math.max(c.o, c.c)), bot = y(Math.min(c.o, c.c));
        return (
          <g key={i} className={'gm-cdl ' + (up ? 'win' : 'loss')}>
            <line x1={cx} x2={cx} y1={y(c.h)} y2={y(c.l)} strokeWidth={2} />
            <rect x={cx - cw / 2} width={cw} y={top} height={Math.max(2, bot - top)} rx={3} />
            {c.label && <text x={cx} y={H + 16} textAnchor="middle" className="cz-lbl">{c.label}</text>}
            {anatomy && <>
              {[['High', c.h], ['Close', c.c], ['Open', c.o], ['Low', c.l]].map(([t, v]) => (
                <g key={t as string}><line x1={cx + cw / 2 + 4} x2={cx + 80} y1={y(v as number)} y2={y(v as number)} className="cz-lead" /><text x={cx + 86} y={y(v as number) + 4} className="cz-ann">{t as string} ${v as number}</text></g>
              ))}
              <text x={cx - cw / 2 - 10} y={(top + bot) / 2 + 4} textAnchor="end" className="cz-ann">Body</text>
              <text x={cx - 10} y={y(c.h) + 12} textAnchor="end" className="cz-ann dim">Wick</text>
            </>}
          </g>
        );
      })}
    </svg>
  );
}

function BigLine({ dir }: { dir: 'up' | 'down' | 'noise' }) {
  const pts = useMemo(() => {
    let v = 50; const out: number[] = [];
    for (let i = 0; i < 60; i++) { v += (Math.sin(i * 1.7) + Math.cos(i * 0.9)) * 2.2 + (dir === 'up' ? 0.7 : dir === 'down' ? -0.7 : 0); out.push(v); }
    return out;
  }, [dir]);
  const mn = Math.min(...pts), mx = Math.max(...pts), W = 600, H = 160;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / 59) * W},${10 + (1 - (v - mn) / (mx - mn)) * (H - 20)}`).join('');
  const tone = dir === 'up' ? 'win' : dir === 'down' ? 'loss' : 'ink';
  return (
    <div className="cz-bigline">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"><path d={d} className={'gm-pl ' + tone} vectorEffect="non-scaling-stroke" /></svg>
      <div className="cz-axes"><span>← earlier</span><span>time</span><span>now →</span></div>
    </div>
  );
}

function MiniLive({ feed, secs }: { feed: Feed; secs: number }) {
  const t1 = Date.now(), pts = feed.hist.BTC.filter(p => p.t >= t1 - secs * 1000);
  if (pts.length < 2) return <div className="cz-live empty">Loading the live BTC-PERP chart…</div>;
  const W = 600, H = 160, mn = Math.min(...pts.map(p => p.p)), mx = Math.max(...pts.map(p => p.p)), sp = mx - mn || 1;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((p.t - (t1 - secs * 1000)) / (secs * 1000)) * W},${12 + (1 - (p.p - mn) / sp) * (H - 24)}`).join('');
  const up = pts[pts.length - 1].p >= pts[0].p;
  return (
    <div className="cz-live">
      <div className="cz-live-h"><span className="gm-live-dot" /> BTC-PERP live · last {secs}s <b className={up ? 'win' : 'loss'}>{money(pts[pts.length - 1].p)}</b></div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"><path d={d} className={'gm-pl ' + (up ? 'win' : 'loss')} vectorEffect="non-scaling-stroke" /></svg>
      <div className="cz-axes"><span>{secs}s ago: {money(pts[0].p)}</span><span>now</span></div>
    </div>
  );
}
