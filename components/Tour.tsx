'use client';
import { Compass } from 'lucide-react';
import { kvSet } from '@/lib/localdb';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

type Step = { sel?: string; title: string; body: string; side?: 'left' | 'right' | 'top' | 'bottom' | 'center' };

const STEPS: Step[] = [
  { title: 'Welcome to practice trading', body: 'This takes about a minute. You trade with simulated money, so you can learn how a trade works with nothing at stake. This tour is only about how the screen works.', side: 'center' },
  { sel: '#watchlist', title: 'Markets', body: 'Pick a market here: crypto, futures, gold, oil, forex or stocks. Click a row to load it on the chart. Your practice balance is in the header.', side: 'left' },
  { sel: '#chartRow', title: 'The chart', body: 'Prices move here. Change the timeframe, chart type and indicators from the toolbar above, and use "Chart settings" for more. Scroll to zoom, drag to move.', side: 'bottom' },
  { sel: '#drawbar', title: 'Drawing tools', body: 'Mark levels and trends: lines, rays, Fibonacci, boxes and text. They are saved for you.', side: 'right' },
  { sel: '#orderdock', title: 'Place a practice trade', body: 'Choose leverage and margin, then press Long if you expect the price to rise, or Short if you expect it to fall. Set a stop loss so a bad trade has a limit. Remember that more leverage means a faster loss.', side: 'left' },
  { sel: '#bottom', title: 'Your trades', body: 'Open positions, your history and a log of everything you did. Review these after each session. This is where you learn.', side: 'top' },
  { sel: '#tbicons', title: 'Alerts, notes and settings', body: 'Alerts play a sound when a price is reached. Notes is for your trade plan and review. Settings shows or hides parts of the screen, switches to the 2×2 four-timeframe view, and can replay this tour.', side: 'right' },
  { title: 'You are ready', body: 'Try this: write a short plan in Notes, open a small trade with a stop loss, then check the result in History. Everything here is practice, and no real order is ever placed.', side: 'center' },
];
const KEY = 'papertrader.tour.v1';
export const TOUR_EVENT = 'pt:tour';

type Box = { x: number; y: number; w: number; h: number };

export default function Tour() {
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  /* first visit starts it after the screen has drawn; Settings can start it again */
  useEffect(() => {
    let seen = false; try { seen = !!localStorage.getItem(KEY); } catch { /* ignore */ }
    const t = seen ? undefined : setTimeout(() => { setI(0); setOn(true); }, 1200);
    const again = () => { setI(0); setOn(true); };
    window.addEventListener(TOUR_EVENT, again);
    return () => { clearTimeout(t); window.removeEventListener(TOUR_EVENT, again); };
  }, []);

  const finish = useCallback(() => { setOn(false); try { kvSet(KEY, String(Date.now())); } catch { /* ignore */ } }, []);

  /* find the box to highlight; a part that is hidden or missing is skipped */
  const measure = useCallback(() => {
    const s = STEPS[i];
    if (!s?.sel) { setBox(null); return; }
    const el = document.querySelector(s.sel) as HTMLElement | null;
    const r = el?.getBoundingClientRect();
    if (!r || r.width < 4 || r.height < 4) { setBox(null); return; }
    const pad = 4;
    setBox({ x: Math.max(0, r.left - pad), y: Math.max(0, r.top - pad), w: Math.min(innerWidth, r.width + pad * 2), h: Math.min(innerHeight, r.height + pad * 2) });
  }, [i]);

  useLayoutEffect(() => {
    if (!on) return;
    const s = STEPS[i];
    if (s.sel && !document.querySelector(s.sel)) { setI(n => Math.min(STEPS.length - 1, n + 1)); return; }   // part is hidden: skip
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [on, i, measure]);

  /* place the card next to the highlight, kept inside the window */
  useLayoutEffect(() => {
    if (!on) return;
    const c = card.current; if (!c) return;
    const w = c.offsetWidth, h = c.offsetHeight, m = 14, W = innerWidth, H = innerHeight;
    if (!box) { setPos({ left: (W - w) / 2, top: (H - h) / 2 }); return; }
    const side = STEPS[i].side ?? 'bottom';
    let left = box.x, top = box.y;
    if (side === 'left') { left = box.x - w - m; top = box.y + 20; }
    else if (side === 'right') { left = box.x + box.w + m; top = box.y + 20; }
    else if (side === 'top') { left = box.x + box.w / 2 - w / 2; top = box.y - h - m; }
    else { left = box.x + box.w / 2 - w / 2; top = box.y + box.h + m; }
    setPos({ left: Math.max(m, Math.min(W - w - m, left)), top: Math.max(m, Math.min(H - h - m, top)) });
  }, [on, i, box]);

  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setI(n => { if (n >= STEPS.length - 1) { finish(); return n; } return n + 1; }); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setI(n => Math.max(0, n - 1)); }
      else e.stopPropagation();   // trading shortcuts stay off while the tour is open
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [on, finish]);

  if (!on) return null;
  const s = STEPS[i], last = i === STEPS.length - 1;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Getting started tour">
      <div className="tourshade" onClick={e => e.stopPropagation()} style={box ? { left: box.x, top: box.y, width: box.w, height: box.h } : { left: '50%', top: '50%', width: 0, height: 0 }} />
      <div className="tourcard" ref={card} style={{ left: pos.left, top: pos.top }}>
        <i className="tourico" aria-hidden="true"><Compass /></i>
        <div className="tourstep" key={"s" + i}>Step {i + 1} of {STEPS.length}</div>
        <h3 key={"h" + i}>{s.title}</h3>
        <p key={"p" + i}>{s.body}</p>
        <div className="touract">
          {!last && <button className="lghost" onClick={finish}>Skip</button>}
          <span className="tourdots" aria-hidden="true">{STEPS.map((_, n) => <i key={n} className={n === i ? 'on' : ''} />)}</span>
          {i > 0 && <button className="lghost" onClick={() => setI(i - 1)}>Back</button>}
          <button key={last ? "go" : "next"} className="lgo sm" onClick={() => (last ? finish() : setI(i + 1))} autoFocus>{last ? 'Start practising' : 'Next'}</button>
        </div>
      </div>
    </div>
  );
}
