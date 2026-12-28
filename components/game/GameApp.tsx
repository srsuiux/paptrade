'use client';
// The beginner course: its list of lessons, and the lesson that is open.
import { useCallback, useEffect, useRef, useState } from 'react';
import { GAME_KEY, loadGame, saveGame, type GameState } from '@/lib/game';
import { useGameFeed } from '@/lib/gameFeed';
import { GIcon, setSound, sfx } from './ui';
import { CourseLesson } from './CourseLesson';
import { COURSE, cLessonIndex, courseUnlocked } from '@/lib/course';
import { closeRun, getRun, openRun, setRunAt } from '@/lib/runs';

export default function GameApp() {
  const feed = useGameFeed();
  const [g, setG] = useState<GameState | null>(null);
  const [course, setCourse] = useState<{ li: number; step: number; token: string } | null>(null);
  const gRef = useRef(g); gRef.current = g;

  // The open lesson is kept in the address bar as a private token (?run=Qm3x…), so a reload opens it again.
  // The link never names the lesson, and it only means something on this device, so a locked one cannot be typed in.
  useEffect(() => {
    const gs = loadGame(); setG(gs);
    const fromUrl = (st: GameState) => {
      const token = new URLSearchParams(window.location.search).get('run'), rec = getRun(token);
      if (!rec || !token || rec.k !== 'course') return null;
      const li = cLessonIndex(rec.id);
      return li >= 0 && courseUnlocked(st.stars, li) ? { li, step: Math.max(0, rec.at | 0), token } : null;
    };
    const first = fromUrl(gs);
    setCourse(first);
    if (!first && window.location.search) setUrl(null);   // clear anything that did not open a lesson
    const onPop = () => setCourse(fromUrl(gRef.current ?? gs));
    window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop);
  }, []);
  const openCourse = (li: number) => {
    if (course) closeRun(course.token);
    const token = openRun('course', COURSE.lessons[li].id, 0); setUrl(token, true); setCourse({ li, step: 0, token }); window.scrollTo(0, 0);
  };
  const closeCourse = () => { if (course) closeRun(course.token); setUrl(null); setCourse(null); };
  // the step is noted from an effect, never from inside a state update (Next's router would update mid-render)
  const courseRef = useRef(course); courseRef.current = course;
  const courseStep = useCallback((step: number) => { const c = courseRef.current; if (c) setRunAt(c.token, step); }, []);
  useEffect(() => { if (g) { saveGame(g); setSound(g.prefs.sound); } }, [g]);
  // another tab changed the course: take its version
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === GAME_KEY && e.newValue) setG(loadGame()); };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }, []);
  const update = useCallback((fn: (s: GameState) => GameState) => setG(s => (s ? fn(s) : s)), []);

  if (!g) return <div className="gm"><div className="gm-loading">Loading your lessons…</div></div>;

  return (
    <div className="gm">
      {course
        ? <CourseLesson key={course.token} li={course.li} startAt={course.step} g={g} feed={feed} update={update} onExit={closeCourse} onStep={courseStep}
            onNext={course.li + 1 < COURSE.lessons.length ? () => openCourse(course.li + 1) : null} />
        : <div className="gm-home tqcourse"><main className="gm-path"><CoursePath g={g} onCourse={openCourse} /></main></div>}
    </div>
  );
}

/** Put a lesson's private token in the address bar (or clear it). Nothing readable goes in the URL. */
function setUrl(token: string | null, push = false) {
  const url = window.location.pathname + (token ? `?run=${token}` : '');
  if (url === window.location.pathname + window.location.search) return;
  if (push) window.history.pushState(null, '', url); else window.history.replaceState(null, '', url);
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
