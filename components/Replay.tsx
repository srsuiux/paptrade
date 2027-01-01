'use client';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MutableRefObject } from 'react';
import { ReplayBook, ReplayFeed, WARMUP } from '@/lib/replay';
import type { DrawStore } from '@/lib/drawStore';
import type { ChartSettings } from '@/lib/settings';
import type { Palette, Theme } from '@/lib/theme';
import { RRS, SLS } from '@/lib/config';
import { fmt, sgn } from '@/lib/format';
import { useFeed } from '@/lib/hooks';
import Chart, { type ChartHandle } from './Chart';
import PropsBar from './PropsBar';

const SPEEDS = [1, 2, 5, 10];   // candles per second

interface Props {
  feed: ReplayFeed; book: ReplayBook; draw: DrawStore; settings: ChartSettings; setSettings: (p: Partial<ChartSettings>) => void; theme: Theme; palette?: Palette;
  leverage: number; setLev: (n: number) => void; margin: string; setMargin: (s: string) => void;
  chartRef: MutableRefObject<ChartHandle | null>; onExit: () => void; studies?: string[]; studyParams?: Record<string, number[]>;
}

/** A time in the form a datetime-local box wants. */
const local = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function Replay({ feed, book, draw, settings, setSettings, theme, palette, leverage, setLev, margin, setMargin, chartRef, onExit, studies, studyParams }: Props) {
  useFeed(feed);
  useSyncExternalStore(book.subscribe, book.getVersion, () => 0);
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(2);
  const [sl, setSl] = useState(0.5), [rr, setRr] = useState(2);
  const [start, setStart] = useState(feed.index);
  const first = Math.min(WARMUP, feed.total - 2);

  const step = useCallback(() => {
    const c = feed.step();
    if (c) { book.onCandle(c); draw.checkAlerts(feed.fs.sym, c.c); }
    if (feed.done) setPlaying(false);
  }, [feed, book, draw]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(step, 1000 / speed);
    return () => clearInterval(t);
  }, [playing, speed, step]);

  function jump(i: number) {
    if (book.positions.length) book.toast('The open replay trade was dropped');
    setPlaying(false); book.discard(); feed.jump(i); setStart(feed.index);
  }
  const random = () => jump(first + Math.random() * Math.max(0, feed.total - 200 - first));
  function goTo(value: string) {
    const t = new Date(value).getTime(); if (!isFinite(t)) return;
    let i = first; while (i < feed.total - 2 && feed.timeAt(i) < t) i++;
    jump(i);
  }
  const trade = (side: 'long' | 'short') => book.open(side, parseFloat(margin), leverage, sl, rr);
  const pos = book.positions[0];

  const keys = useRef({ step, trade });
  keys.current = { step, trade };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      if (e.key === ' ') { e.preventDefault(); if (!e.repeat) setPlaying(v => !v); }
      else if (e.key === '.') keys.current.step();
      else if (e.key.toLowerCase() === 'l') keys.current.trade('long');
      else if (e.key.toLowerCase() === 's') keys.current.trade('short');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const st = book.stats, price = feed.mkt.price as number;
  // the fitted model has seen the later candles, and the countdown is for live ones
  const replaySettings: ChartSettings = { ...settings, show: { ...settings.show, model: false }, overlay: { ...settings.overlay, countdown: false } };

  return (
    <div className="replay">
      <div className="replaybar" role="toolbar" aria-label="Bar replay">
        <b>⏪ Replay · {feed.fs.sym} {feed.tf.k}</b>
        <button onClick={e => { e.currentTarget.blur(); setPlaying(v => !v); }} disabled={feed.done} title="Play or pause (Space)">{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button onClick={step} disabled={feed.done} title="Next candle ( . )">Step ▸|</button>
        <select value={speed} onChange={e => { setSpeed(+e.target.value); e.target.blur(); }} aria-label="Speed">{SPEEDS.map(s => <option key={s} value={s}>{s}×</option>)}</select>
        <label>From <input type="datetime-local" value={local(feed.timeAt(start))} min={local(feed.timeAt(first))} max={local(feed.timeAt(feed.total - 2))} onChange={e => goTo(e.target.value)} /></label>
        <button onClick={random}>Random</button>
        {pos ? <button onClick={() => book.close(pos.id, 'Manual')}>Close at {fmt(price, feed.fs.dec)}</button> : <>
          <button className="l" onClick={() => trade('long')} title="Practice long (L)">Long</button>
          <button className="s" onClick={() => trade('short')} title="Practice short (S)">Short</button>
          <label>$<input type="number" min={1} value={margin} onChange={e => setMargin(e.target.value)} /></label>
          <label><input type="number" min={1} max={50} value={leverage} onChange={e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 50) setLev(n); }} />x</label>
          <label>Stop <select value={sl} onChange={e => { setSl(+e.target.value); e.target.blur(); }}>{SLS.map(v => <option key={v} value={v}>{v}%</option>)}</select></label>
          <label>Target <select value={rr} onChange={e => { setRr(+e.target.value); e.target.blur(); }}>{RRS.map(v => <option key={v} value={v}>{v}R</option>)}</select></label>
        </>}
        <span className="grow2" />
        <span title="Fees included. Kept only until you leave replay; your balance is not touched.">
          {st.n ? <>{st.wins}/{st.n} won · <b className={st.net >= 0 ? 'up' : 'dn'}>{sgn(st.net)}</b> · {st.r >= 0 ? '+' : ''}{st.r.toFixed(1)}R</> : 'Practice only · balance not touched'}
          {feed.done ? ' · end of history' : ''}
        </span>
        <button onClick={onExit}>Exit replay</button>
      </div>
      <Chart ref={chartRef} feed={feed} store={book} draw={draw} positions={book.positions} history={book.closed} settings={replaySettings} setSettings={setSettings} theme={theme} palette={palette}
        leverage={leverage} setLev={setLev} margin={margin} setMargin={setMargin} onInstant={trade} resetKey={`replay|${start}`} studies={studies} studyParams={studyParams} compact>
        <PropsBar draw={draw} onTrade={side => trade(side)} />
      </Chart>
    </div>
  );
}
