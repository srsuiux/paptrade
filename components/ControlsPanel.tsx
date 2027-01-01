'use client';
import { useState, type ReactNode } from 'react';
import { fmt } from '@/lib/format';
import { toolOf, PALETTE, type Dash } from '@/lib/drawings';
import { useDraw, useFeed } from '@/lib/hooks';
import { CHART_TYPES, DEFAULT_SETTINGS, type ChartSettings } from '@/lib/settings';
import { usePersisted } from '@/lib/persist';
import type { DrawStore } from '@/lib/drawStore';
import { computeAll, technicals, type IndParams } from '@/lib/indicators';
import { analyse, terms, ENTRY, RR, STOP_ATR } from '@/lib/signal';
import type { MarketFeed } from '@/lib/market';
import Icon from './Icon';
import ModelSection from './ModelSection';

function Sec({ title, children, open = true, right }: { title: string; children: ReactNode; open?: boolean; right?: ReactNode }) {
  const [o, setO] = usePersisted('controls.' + title.replace(/\s*\(.*\)$/, ''), open);
  return (
    <div className="csec">
      <div className="ch" onClick={() => setO(!o)}><span>{o ? '▾' : '▸'} {title}</span><span onClick={e => e.stopPropagation()}>{right}</span></div>
      {o && <div className="cb">{children}</div>}
    </div>
  );
}
const Tog = ({ on, set, label, hint }: { on: boolean; set: (v: boolean) => void; label: string; hint?: string }) => (
  <label className="tog" title={hint}><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} /><span>{label}</span></label>
);
function Num({ v, set, min = 1, max = 500, step = 1 }: { v: number; set: (n: number) => void; min?: number; max?: number; step?: number }) {
  return <input className="num" type="number" value={v} min={min} max={max} step={step} onChange={e => { const n = +e.target.value; if (n >= min && n <= max) set(n); }} />;
}

export default function ControlsPanel({ settings, setSettings, draw, sym, dec, feed, onSnapshot, onCsv, chartOnly, noModel }: {
  settings: ChartSettings; setSettings: (p: Partial<ChartSettings>) => void; draw: DrawStore; sym: string; dec: number; feed: MarketFeed; onSnapshot: () => void; onCsv: () => void;
  chartOnly?: boolean;   // no account on screen, so the trade overlays and shortcuts are left out
  noModel?: boolean;     // during replay: the fitted model has seen the later candles
}) {
  useDraw(draw); useFeed(feed);
  const st = settings, p = st.p;
  const setP = (x: Partial<IndParams>) => setSettings({ p: { ...p, ...x } });
  const setShow = (k: keyof ChartSettings['show'], v: boolean) => setSettings({ show: { ...st.show, [k]: v } });
  const setOv = (k: keyof ChartSettings['overlay'], v: boolean) => setSettings({ overlay: { ...st.overlay, [k]: v } });
  const mine = draw.forSym(sym), alerts = draw.alerts.filter(a => a.sym === sym);
  const cs = feed.candles, ind = cs.length > 1 ? computeAll(cs, feed.tf.sec, p) : null;
  const readings = ind ? technicals(cs, ind, p) : [];
  const sig = ind ? analyse(cs, ind) : null, parts = ind ? terms(cs, ind, cs.length - 2) : null;   // last closed candle
  const score = parts ? parts.reduce((s, x) => s + x.points, 0) : 0, last = sig?.trades[sig.trades.length - 1], open = last && last.end == null ? last : null;
  const signed = (v: number, d = 0) => (v > 0 ? '+' : '') + v.toFixed(d);
  const bulls = readings.filter(r => r.vote > 0).length, bears = readings.filter(r => r.vote < 0).length, net = bulls - bears;
  const verdict = net >= 3 ? 'Mostly bullish' : net <= -3 ? 'Mostly bearish' : 'Mixed';
  return (
    <aside id="controls">
      <div className="ctop"><b>Chart settings</b><button className="ghost" title="Hide panel (P)" onClick={() => setSettings({ panel: false })}>✕</button></div>
      <div className="cscroll">
        <Sec title="Chart">
          <div className="lblr">Chart type</div>
          <div className="seg wrap">{CHART_TYPES.map(t => <button key={t.k} className={st.type === t.k ? 'on' : ''} onClick={() => setSettings({ type: t.k })}>{t.label}</button>)}</div>
          <div className="trow">
            <Tog on={st.autoScale} set={v => setSettings({ autoScale: v })} label="Auto scale" hint="Drag the price axis to scale manually; double-click the axis to go back to auto" />
            <Tog on={st.log} set={v => setSettings({ log: v })} label="Log scale" />
          </div>
          <div className="trow"><label className="col">Up <input type="color" value={st.upColor} onChange={e => setSettings({ upColor: e.target.value })} /></label>
            <label className="col">Down <input type="color" value={st.dnColor} onChange={e => setSettings({ dnColor: e.target.value })} /></label>
            <button className="mini" onClick={() => setSettings({ upColor: DEFAULT_SETTINGS.upColor, dnColor: DEFAULT_SETTINGS.dnColor })}>Default</button>
            <button className="mini" onClick={onSnapshot}><Icon n="camera" size={13} /> PNG</button>
            <button className="mini" onClick={onCsv} title="Download the loaded candles as a spreadsheet file">CSV</button></div>
        </Sec>

        {!noModel && <Sec title={`Model from history · ${feed.tf.k}`}>
          <Tog on={st.show.model} set={v => setShow('model', v)} label="Show past calls on chart" hint="Diamonds where the model, trained only on earlier candles, would have called long or short" />
          <ModelSection feed={feed} dec={dec} />
        </Sec>}

        <Sec title={`Long / Short signal · ${feed.tf.k}`} open={false}>
          <Tog on={st.show.signal} set={v => setShow('signal', v)} label="Show on chart" hint="L / S arrows, plus entry, stop and target of the open signal trade" />
          {sig && parts ? <>
            <div className="score"><b className={score >= ENTRY ? 'up' : score <= -ENTRY ? 'dn' : ''}>{score >= ENTRY ? 'Long zone' : score <= -ENTRY ? 'Short zone' : 'No trade'}</b><small>score {signed(score)} of ±100 · needs ±{ENTRY}</small></div>
            {parts.map(t => <div key={t.name} className="reading" title={t.math}><span>{t.name} <small>{t.math}</small></span><span className={t.points > 0 ? 'up' : t.points < 0 ? 'dn' : ''}>{signed(t.points)}/{t.max}</span></div>)}
            {open && <div className="note"><b className={open.side === 'long' ? 'up' : 'dn'}>Open {open.side} signal</b> · entry {fmt(open.entry, dec)} · stop {fmt(open.sl, dec)} · target {fmt(open.tp, dec)}</div>}
            <div className="lblr">Backtest · last {cs.length} candles</div>
            {sig.stats.trades ? <>
              <div className="reading"><span>Finished trades</span><span>{sig.stats.trades}</span></div>
              <div className="reading"><span>Win rate (needs {sig.stats.needPct.toFixed(0)}%)</span><span>{sig.stats.winPct.toFixed(0)}%</span></div>
              <div className="reading"><span>Average per trade, after fees</span><span className={sig.stats.avgR > 0 ? 'up' : 'dn'}>{signed(sig.stats.avgR, 2)} R</span></div>
              <div className="reading"><span>Total</span><span className={sig.stats.totalR > 0 ? 'up' : 'dn'}>{signed(sig.stats.totalR, 1)} R</span></div>
              <div className="reading"><span>Fees per trade</span><span>{sig.stats.feeR.toFixed(2)} R</span></div>
            </> : <div className="note">No finished signal trades in these candles.</div>}
            <div className="note">Stop = {STOP_ATR} × ATR, target = {RR} × the stop. 1 R = the amount risked to the stop. A small, past sample: it does not predict the next trade.</div>
          </> : <div className="note">Needs at least {p.ma} candles.</div>}
        </Sec>

        <Sec title={`Technicals · ${feed.tf.k}`} open={false}>
          {readings.length ? <>
            <div className="score"><b className={net >= 3 ? 'up' : net <= -3 ? 'dn' : ''}>{verdict}</b><small>{bulls} up · {readings.length - bulls - bears} flat · {bears} down</small></div>
            <div className="meter"><i style={{ width: (bulls / readings.length) * 100 + '%', background: 'var(--up)' }} /><i style={{ marginLeft: 'auto', width: (bears / readings.length) * 100 + '%', background: 'var(--dn)' }} /></div>
            {readings.map(r => <div key={r.name} className="reading"><span>{r.name}</span><span className={r.vote > 0 ? 'up' : r.vote < 0 ? 'dn' : ''}>{r.value}</span></div>)}
            <div className="note">A readout of the indicators, not a trade signal.</div>
          </> : <div className="note">Waiting for candles…</div>}
        </Sec>

        <Sec title="Indicators">
          <div className="irow"><Tog on={st.show.ema} set={v => setShow('ema', v)} label="EMA" /><Num v={p.ema1} set={n => setP({ ema1: n })} /><Num v={p.ema2} set={n => setP({ ema2: n })} /></div>
          <div className="irow"><Tog on={st.show.ma} set={v => setShow('ma', v)} label="MA" /><Num v={p.ma} set={n => setP({ ma: n })} max={400} />
            <select value={p.maType} onChange={e => setP({ maType: e.target.value as 'sma' | 'ema' })}><option value="sma">SMA</option><option value="ema">EMA</option></select></div>
          <div className="irow"><Tog on={st.show.vwap} set={v => setShow('vwap', v)} label="VWAP" hint="Resets every UTC day" /></div>
          <div className="irow"><Tog on={st.show.bb} set={v => setShow('bb', v)} label="Bollinger" /><Num v={p.bbLen} set={n => setP({ bbLen: n })} /><Num v={p.bbDev} set={n => setP({ bbDev: n })} max={5} step={0.5} min={0.5} /></div>
          <div className="irow"><Tog on={st.show.vol} set={v => setShow('vol', v)} label="Volume" /></div>
          <div className="irow"><Tog on={st.show.rsi} set={v => setShow('rsi', v)} label="RSI" /><Num v={p.rsiLen} set={n => setP({ rsiLen: n })} max={100} /></div>
          <div className="irow"><Tog on={st.show.macd} set={v => setShow('macd', v)} label="MACD" /><Num v={p.macdF} set={n => setP({ macdF: n })} /><Num v={p.macdS} set={n => setP({ macdS: n })} /><Num v={p.macdSig} set={n => setP({ macdSig: n })} /></div>
          <div className="irow"><Tog on={st.show.stoch} set={v => setShow('stoch', v)} label="Stochastic" hint="14, 3, 3" /></div>
          <div className="irow"><Tog on={st.show.st} set={v => setShow('st', v)} label="Supertrend" hint="ATR 10, multiplier 3" /></div>
          <div className="irow"><Tog on={st.show.cross} set={v => setShow('cross', v)} label="EMA cross marks" hint="Arrow where the fast EMA crosses the slow EMA" /></div>
          <div className="irow"><Tog on={st.show.vp} set={v => setShow('vp', v)} label="Volume profile" hint="Volume by price for the visible candles, with the point of control" /></div>
          <div className="irow"><Tog on={st.show.sr} set={v => setShow('sr', v)} label="Auto support / resistance" hint="Swing highs and lows in view; the number is how many swings share the level" /></div>
          <div className="irow"><Tog on={st.show.pdl} set={v => setShow('pdl', v)} label="Prior day H / L / C" hint="Previous UTC day" /></div>
          <div className="note">Numbers are the lengths (EMA fast / slow, MA length, Bollinger length / deviations, RSI length, MACD fast / slow / signal).</div>
        </Sec>

        <Sec title="Show on chart" open={false}>
          <div className="tgrid">
            <Tog on={st.overlay.legend} set={v => setOv('legend', v)} label="OHLC legend" />
            <Tog on={st.overlay.priceLine} set={v => setOv('priceLine', v)} label="Last price line" />
            <Tog on={st.overlay.countdown} set={v => setOv('countdown', v)} label="Candle timer" />
            {!chartOnly && <>
              <Tog on={st.overlay.positions} set={v => setOv('positions', v)} label="Open trade lines" />
              <Tog on={st.overlay.zones} set={v => setOv('zones', v)} label="TP / SL zones" />
              <Tog on={st.overlay.liq} set={v => setOv('liq', v)} label="Liquidation line" />
              <Tog on={st.overlay.markers} set={v => setOv('markers', v)} label="Closed-trade markers" />
            </>}
            <Tog on={st.overlay.alerts} set={v => setOv('alerts', v)} label="Price alerts" />
          </div>
        </Sec>

        <Sec title={`Drawings (${mine.length})`} right={<span className="mini-actions">
          <button className="ib" title="Undo" disabled={!draw.canUndo} onClick={() => draw.undo()}><Icon n="undo" size={14} /></button>
          <button className="ib" title="Redo" disabled={!draw.canRedo} onClick={() => draw.redo()}><Icon n="redo" size={14} /></button>
          <button className={'ib' + (draw.hideAll ? ' on' : '')} title="Show / hide all" onClick={() => draw.set({ hideAll: !draw.hideAll })}><Icon n={draw.hideAll ? 'eyeoff' : 'eye'} size={14} /></button></span>}>
          <div className="lblr">Style for new drawings</div>
          <div className="trow"><div className="sw">{PALETTE.map(c => <i key={c} style={{ background: c === '#ffffff' ? 'var(--text)' : c }} className={draw.style.color === c ? 'on' : ''} onClick={() => draw.setStyle({ color: c })} />)}</div>
            <select value={draw.style.width} onChange={e => draw.setStyle({ width: +e.target.value })}>{[1, 2, 3, 4].map(w => <option key={w} value={w}>{w}px</option>)}</select>
            <select value={draw.style.dash} onChange={e => draw.setStyle({ dash: e.target.value as Dash })}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select></div>
          <div className="trow"><Tog on={draw.magnet} set={v => draw.set({ magnet: v })} label="Magnet" /><Tog on={draw.stay} set={v => draw.set({ stay: v })} label="Stay in tool" /></div>
          {mine.length ? <div className="dlist">{mine.slice().reverse().map(d => (
            <div key={d.id} className={'drow' + (draw.selected === d.id ? ' sel' : '')} onClick={() => { draw.setTool('cursor'); draw.select(d.id); }}>
              <i className="dot" style={{ background: d.color === '#ffffff' ? 'var(--text)' : d.color }} />
              <span className="nm">{toolOf(d.type).label}{d.text ? ` · ${d.text}` : ''}</span>
              <button className="ib" title={d.hidden ? 'Show' : 'Hide'} onClick={e => { e.stopPropagation(); draw.patch(d.id, { hidden: !d.hidden }); }}><Icon n={d.hidden ? 'eyeoff' : 'eye'} size={14} /></button>
              <button className="ib" title={d.locked ? 'Unlock' : 'Lock'} onClick={e => { e.stopPropagation(); draw.patch(d.id, { locked: !d.locked }); }}><Icon n={d.locked ? 'lock' : 'unlock'} size={14} /></button>
              <button className="ib del" title="Delete" onClick={e => { e.stopPropagation(); draw.remove(d.id); }}><Icon n="trash" size={14} /></button>
            </div>))}
          </div> : <div className="note">Nothing drawn on {sym} yet. Pick a tool on the left bar.</div>}
          {mine.length > 0 && <button className="mini" style={{ marginTop: 8 }} onClick={() => draw.clearSym(sym)}>Remove all on {sym}</button>}
        </Sec>

        <Sec title={`Price alerts (${alerts.length})`}>
          {alerts.length ? alerts.map(a => (
            <div key={a.id} className="drow"><span className="nm">🔔 {sym} {a.dir === 'up' ? '≥' : '≤'} {fmt(a.price, dec)}</span><button className="ib del" onClick={() => draw.removeAlert(a.id)}><Icon n="trash" size={14} /></button></div>
          )) : <div className="note">Use the bell tool on the left bar, then click a price. You get a toast and a log entry when it is crossed.</div>}
        </Sec>

        <Sec title="Shortcuts" open={false}>
          <div className="note">P chart settings · F full screen · {chartOnly ? '' : 'C center trade · '}R reset view · {chartOnly ? '' : 'L / S long / short · '}Del delete drawing · Ctrl+Z undo · Ctrl+Shift+Z redo · Ctrl+D duplicate · Esc cancel · Shift+drag measure · Shift while drawing = straight line / square · Shift while moving = one axis · Cmd/Ctrl while drawing flips the magnet · Alt+T trend · Alt+H horizontal · Alt+V vertical · Alt+F fib · drag price axis to scale · double-click axis for auto · right-click the chart for quick actions · ← → pan · + / − zoom · End jumps to the latest candle.</div>
        </Sec>
      </div>
    </aside>
  );
}
