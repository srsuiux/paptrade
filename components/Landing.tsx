'use client';
import Logo from './Logo';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { afterSignIn } from '@/lib/popout';
import ThemeFab from './ThemeFab';

type Shot = { src: string; alt: string };
type Feature = { tag: string; title: string; body: string; points: string[]; shot: Shot };

const FEATURES: Feature[] = [
  { tag: 'Markets', title: 'Real prices across every market', body: 'Crypto is live. Index futures, gold, oil, forex and stocks come from public data. Every market is one click away in a TradingView-style watchlist.',
    points: ['31 markets in six groups', 'Last price, change and day range at a glance', 'Falls back to simulated prices if a feed is down, and says so'], shot: { src: '/landing/markets-gold.jpg', alt: 'Gold selected in the markets watchlist' } },
  { tag: 'Charts', title: 'Four timeframes, one screen', body: 'See the trend and the entry together. Watch the same market on 1m, 5m, 15m and 1h side by side, each with its own indicators.',
    points: ['One chart or a 2×2 grid', 'Drawings and alerts show in every cell', 'Your layout is remembered'], shot: { src: '/landing/grid-2x2.jpg', alt: 'The same market on four timeframes' } },
  { tag: 'Alerts', title: 'Price alerts that you can hear', body: 'Set a level once and carry on. When the price reaches it you get a toast, a log entry and a sound you choose.',
    points: ['Chime, bell, beeps or siren, with volume', 'One-tap alerts at ±0.5% and ±1%', 'Click an alert line on the chart to remove it'], shot: { src: '/landing/alerts.jpg', alt: 'The price alerts menu with sound options' } },
  { tag: 'Journal', title: 'Write the plan before you trade', body: 'Notes opens beside the chart as a block editor. Start from a trade plan or a review template, tick the checklist, and look back at past notes.',
    points: ['Many notes, searchable, with undo on delete', 'Trade plan and review templates', 'Type / for headings, to-dos, quotes and more'], shot: { src: '/landing/notes.jpg', alt: 'A trade plan note next to the chart' } },
  { tag: 'Analysis', title: 'Indicators and drawing tools', body: 'EMA, VWAP, Bollinger, RSI, MACD and more. Draw lines, channels and Fibonacci levels, and drag your stop loss and take profit right on the chart.',
    points: ['Candles, Heikin Ashi, line, area and bars', 'Auto, log and percent scales', 'Export the chart as PNG or CSV'], shot: { src: '/landing/chart-settings.jpg', alt: 'Chart settings with indicators' } },
  { tag: 'Honest tools', title: 'Models that show their test results', body: 'On crypto you can fit a probability model to past candles. It is tested on candles it did not learn from, and the result is always shown, because these tools are unproven.',
    points: ['Test results are never hidden', 'Not advice, and labelled that way', 'A tool to think with, not to follow'], shot: { src: '/landing/model-from-history.jpg', alt: 'A probability model fitted to past candles' } },
];

const STATS: [string, string][] = [['31', 'markets to practise on'], ['4', 'timeframes at once'], ['$100', 'practice balance to start'], ['0', 'real orders, ever']];
const STEPS: [string, string][] = [['Create a local account', 'A name and an optional password, kept on this device. No email, no server.'], ['Name your database', 'Your trades, notes and game progress are saved in it. Back it up as a file whenever you like.'], ['Take the tour', 'A one-minute walk through the screen, then trade with practice money.']];

/* A quiet rising candle chart behind the closing banner: drawn once, from a fixed seed, so it never changes between visits. */
const CANDLES = (() => {
  let seed = 7, price = 70; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 34 }, (_, i) => {
    const o = price, c = o + (rnd() - 0.38) * 9, h = Math.max(o, c) + rnd() * 4, l = Math.min(o, c) - rnd() * 4;
    price = c; return { x: 8 + i * 24, o, c, h, l };
  });
})();
function FinalCandles() {
  const lo = Math.min(...CANDLES.map(k => k.l)), hi = Math.max(...CANDLES.map(k => k.h)), y = (v: number) => 230 - ((v - lo) / (hi - lo)) * 200;
  return (
    <svg className="lfinal-chart" viewBox="0 0 824 240" preserveAspectRatio="none" aria-hidden="true">
      {CANDLES.map(k => {
        const up = k.c >= k.o, top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c));
        return <g key={k.x} className={up ? 'u' : 'd'}><line x1={k.x + 6} x2={k.x + 6} y1={y(k.h)} y2={y(k.l)} /><rect x={k.x} y={top} width="12" height={Math.max(2, bot - top)} rx="1.5" /></g>;
      })}
    </svg>
  );
}

export default function Landing() {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const mock = useRef<HTMLDivElement>(null);

  /* reveal sections as they scroll in; flatten and lift the 3D mockup as the page scrolls */
  useEffect(() => {
    const r = root.current; if (!r) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const els = r.querySelectorAll<HTMLElement>('[data-reveal]');
    if (calm) { els.forEach(e => e.classList.add('in')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { root: r, threshold: 0.15 });
    els.forEach(e => io.observe(e));
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => mock.current?.style.setProperty('--p', String(Math.min(1, r.scrollTop / 520)))); };
    r.addEventListener('scroll', onScroll, { passive: true });
    return () => { io.disconnect(); r.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  /* the mockup leans toward the pointer */
  const tilt = (e: React.PointerEvent<HTMLDivElement>) => {
    const m = mock.current; if (!m || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const b = e.currentTarget.getBoundingClientRect();
    m.style.setProperty('--mx', String(((e.clientX - b.left) / b.width - 0.5).toFixed(3)));
    m.style.setProperty('--my', String(((e.clientY - b.top) / b.height - 0.5).toFixed(3)));
  };
  const rest = () => { mock.current?.style.setProperty('--mx', '0'); mock.current?.style.setProperty('--my', '0'); };
  const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const start = () => {   // straight into the dashboard as a guest; a shared link goes on to its asset
    const q = new URLSearchParams(window.location.search);
    router.push(afterSignIn(q.get('asset'), q.get('tf')));
  };

  return (
    <div id="landing" ref={root}>
      <header className="lnav">
        <div className="lnavin">
          <a className="lbrand" href="#home" onClick={jump('home')}><Logo size={22} /> paptrade</a>
          <nav aria-label="Page">
            <a href="#features" onClick={jump('features')}>Features</a>
            <a href="#how" onClick={jump('how')}>How it works</a>
            <a href="https://github.com/srsuiux/paptrade" target="_blank" rel="noreferrer">GitHub</a>
          </nav>
          <button className="lgo sm" onClick={start}>Start practising</button>
        </div>
      </header>

      <main id="home">
        <section className="lhero">
          <p className="leyebrow">Futures practice · no real money</p>
          <h1>Practise trading the markets <span>before you risk a dollar.</span></h1>
          <p className="lsub">A professional-style chart, real market prices and $100 of practice money. Learn to plan, size and manage a trade with nothing at stake.</p>
          <div className="lcta">
            <button className="lgo" onClick={start}>Start practising →</button>
            <a className="lghost big" href="#features" onClick={jump('features')}>See what is inside</a>
          </div>
          <p className="lnote">Free and open source. Your data stays on your device. Nothing places a real order.</p>

          <div className="stage" onPointerMove={tilt} onPointerLeave={rest} aria-hidden="true">
            <div className="mock" ref={mock}>
              <div className="mockwin">
                <div className="mockbar"><i /><i /><i /><span>paptrade.vercel.app/practice-trade</span></div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/landing/workspace.jpg" width={1477} height={812} alt="" />
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="mockfloat f1" src="/landing/alerts.jpg" width={1477} height={812} alt="" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="mockfloat f2" src="/landing/notes.jpg" width={1477} height={812} alt="" />
            </div>
          </div>
        </section>

        <section className="lstats" aria-label="At a glance">
          {STATS.map(([n, l]) => <div key={l} data-reveal><b>{n}</b><span>{l}</span></div>)}
        </section>

        <section id="features" className="lfeat">
          <div className="lhead" data-reveal><p className="leyebrow">Features</p><h2>Everything you need to practise properly</h2><p className="lsub">Scroll through what is inside.</p></div>
          {FEATURES.map((f, i) => (
            <article key={f.title} className={'frow' + (i % 2 ? ' flip' : '')} data-reveal>
              <div className="ftext">
                <span className="ftag">{f.tag}</span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <ul>{f.points.map(p => <li key={p}>{p}</li>)}</ul>
              </div>
              <figure className="fshot">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.shot.src} width={1477} height={812} alt={f.shot.alt} loading="lazy" />
              </figure>
            </article>
          ))}
        </section>

        <section id="how" className="lhow">
          <div className="lhead" data-reveal><p className="leyebrow">How it works</p><h2>From first visit to first trade in a minute</h2></div>
          <ol>{STEPS.map(([t, d], i) => <li key={t} data-reveal><span className="num">{i + 1}</span><h3>{t}</h3><p>{d}</p></li>)}</ol>
        </section>

        <section className="lfinal" data-reveal>
          <FinalCandles />
          <div className="lfinal-in">
            <p className="lfinal-tag"><i aria-hidden="true" /> Practice account · ready in a minute</p>
            <h2>Make your first mistakes here, <span>where they are free.</span></h2>
            <p className="lsub">Start with $100 of practice money and real prices.</p>
            <ul className="lfinal-facts">
              <li><b>$100</b><span>practice balance</span></li>
              <li><b>Live</b><span>public market prices</span></li>
              <li><b>0</b><span>real orders, ever</span></li>
            </ul>
            <div className="lcta">
              <button className="lgo" onClick={start}>Start practising →</button>
              <a className="lghost big" href="#features" onClick={jump('features')}>See what is inside</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lfoot">
        <div className="lfootin">
          <div className="fcol brandcol">
            <span className="lbrand"><Logo size={22} /> paptrade</span>
            <p>Practise futures trading with simulated money and real market prices.</p>
          </div>
          <div className="fcol"><h5>Product</h5><a href="#features" onClick={jump('features')}>Features</a><a href="#how" onClick={jump('how')}>How it works</a></div>
          <div className="fcol"><h5>Project</h5><a href="https://github.com/srsuiux/paptrade" target="_blank" rel="noreferrer">GitHub</a><a href="https://github.com/srsuiux/paptrade#readme" target="_blank" rel="noreferrer">Documentation</a></div>
        </div>
        <p className="fine">A learning tool, not financial advice. All money is simulated and nothing here places a real order. Some prices are delayed.</p>
      </footer>

      <ThemeFab />
    </div>
  );
}
