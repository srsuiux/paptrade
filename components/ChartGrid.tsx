'use client';
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { TFS, futOf, type Tf } from '@/lib/config';
import { MarketFeed } from '@/lib/market';
import type { DrawStore } from '@/lib/drawStore';
import type { ChartSettings } from '@/lib/settings';
import type { AccountStore } from '@/lib/store';
import type { Theme } from '@/lib/theme';
import type { Closed, Position, Side } from '@/lib/types';
import Chart, { type ChartHandle } from './Chart';
import { openChart } from '@/lib/popout';

interface Props {
  feed: MarketFeed; store: AccountStore; draw: DrawStore; positions: Position[]; history: Closed[];
  settings: ChartSettings; setSettings: (p: Partial<ChartSettings>) => void; theme: Theme;
  leverage: number; setLev: (n: number) => void; margin: string; setMargin: (s: string) => void; onInstant: (side: Side) => void;
  tfs: string[]; setTfs: (t: string[]) => void;
  chartRef: MutableRefObject<ChartHandle | null>; propsBar: ReactNode;
}

const tfOf = (k: string): Tf => TFS.find(t => t.k === k) ?? TFS[0];

/** The same market at four timeframes at once. Cell 1 uses the app's main feed (it drives trading); the other three have their own price feeds. */
export default function ChartGrid(p: Props) {
  const [extra] = useState(() => [new MarketFeed(), new MarketFeed(), new MarketFeed()]);
  const [active, setActive] = useState(0);
  const cells = useRef<(ChartHandle | null)[]>([null, null, null, null]);
  const sym = p.feed.fs.sym;

  // main feed shows the first timeframe
  useEffect(() => { if (p.feed.tf.k !== p.tfs[0]) p.feed.setTf(tfOf(p.tfs[0])); }, [p.tfs[0]]);   // eslint-disable-line react-hooks/exhaustive-deps
  // the other feeds follow the market and their own timeframe
  useEffect(() => {
    extra.forEach((f, i) => { f.fs = futOf(sym); f.tf = tfOf(p.tfs[i + 1]); f.start(); });
    return () => extra.forEach(f => f.stop());
  }, [sym, extra]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { extra.forEach((f, i) => { const t = tfOf(p.tfs[i + 1]); if (f.tf.k !== t.k) f.setTf(t); }); }, [p.tfs, extra]);
  useEffect(() => { p.chartRef.current = cells.current[active]; }, [active, p.chartRef]);

  const feeds = [p.feed, ...extra];
  return (
    <div className="cgrid">
      {feeds.map((f, i) => (
        <div key={i} className={'cell' + (i === active ? ' on' : '')} onPointerDownCapture={() => { if (active !== i) setActive(i); }}>
          <div className="cellhead">
            <b>{sym}</b>
            <select className="tbsel" value={p.tfs[i]} aria-label={`Timeframe for chart ${i + 1}`} onChange={e => { const n = [...p.tfs]; n[i] = e.target.value; p.setTfs(n); }}>
              {TFS.map(t => <option key={t.k} value={t.k}>{t.k}</option>)}
            </select>
            <button className="cellpop" title={`Open the ${p.tfs[i]} chart in a new tab`} aria-label={`Open the ${p.tfs[i]} chart in a new tab`} onClick={() => openChart(sym, p.tfs[i], cells.current[i]?.view())}>↗</button>
          </div>
          <Chart ref={h => { cells.current[i] = h; if (i === active) p.chartRef.current = h; }} feed={f} store={p.store} draw={p.draw} positions={p.positions} history={p.history}
            settings={p.settings} setSettings={p.setSettings} theme={p.theme} leverage={p.leverage} setLev={p.setLev} margin={p.margin} setMargin={p.setMargin}
            onInstant={p.onInstant} resetKey={`${sym}|${p.tfs[i]}|${i}`} compact active={i === active}>
            {i === active ? p.propsBar : null}
          </Chart>
        </div>
      ))}
    </div>
  );
}
