'use client';
import { useEffect, useRef, useState } from 'react';
import Chart, { type ChartHandle } from './Chart';
import ControlsPanel from './ControlsPanel';
import DrawToolbar from './DrawToolbar';
import { AddFundsModal, MoveMoneyModal, TradeModal } from './Modals';
import OrderPanel from './OrderPanel';
import Portfolio from './Portfolio';
import PositionsPanel from './PositionsPanel';
import PropsBar from './PropsBar';
import Resizer from './Resizer';
import TopBar from './TopBar';
import Watch from './Watch';
import { watch } from '@/lib/watch';
import { CHART_TYPES, DEFAULT_SETTINGS, PRESETS, loadSettings, saveSettings, type ChartSettings } from '@/lib/settings';
import { TFS } from '@/lib/config';
import { DrawStore } from '@/lib/drawStore';
import { autoLevels, liqPrice } from '@/lib/engine';
import { fmt } from '@/lib/format';
import { ServicesCtx, useAccount, useDraw, useFeed, useSpot, type Services } from '@/lib/hooks';
import { MarketFeed } from '@/lib/market';
import { SpotPrices } from '@/lib/spot';
import { AccountStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import type { Side, Template, TpSl } from '@/lib/types';

export default function Trader() {
  const [svc] = useState<Services>(() => ({ store: new AccountStore(), feed: new MarketFeed(), spot: new SpotPrices(), draw: new DrawStore() }));
  const { store, feed, spot, draw } = svc;
  const acct = useAccount(store);
  useFeed(feed); useSpot(spot); useDraw(draw);
  const { pref: themePref, theme } = useTheme();

  const chart = useRef<ChartHandle>(null);
  const [view, setView] = useState<'futures' | 'portfolio' | 'watch'>('futures');
  const [st, setSt] = useState<ChartSettings>(DEFAULT_SETTINGS);
  const [lev, setLev] = useState(25);
  const [margin, setMargin] = useState('50');
  const [tpsl, setTpsl] = useState<TpSl>({ mode: 'auto', sl: 0.8, rr: 3, manualSl: '', manualTp: '' });
  const [noside, setNoside] = useState(false);
  const [full, setFull] = useState(false);
  const [modal, setModal] = useState<null | { kind: 'move'; dir?: 'toInvest' | 'toFutures' } | { kind: 'add' } | { kind: 'trade'; sym: string; side: 'buy' | 'sell' }>(null);
  const [toast, setToast] = useState<{ msg: string; kind: string; n: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setSettings = (p: Partial<ChartSettings>) => setSt(s => { const n = { ...s, ...p }; saveSettings(n); return n; });

  /* wire services together, start feeds */
  useEffect(() => {
    const show = (msg: string, kind?: string) => { setToast({ msg, kind: kind ?? '', n: Date.now() }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3200); };
    store.toast = show;
    store.onClosed = net => chart.current?.flash(net > 0);
    feed.onPrice = (s, p) => { store.onPrice(s, p); draw.checkAlerts(s, p); };
    feed.onMode = m => store.load(m);
    draw.onAlert = (a, price) => {
      const dec = feed.fs.dec;
      show(`🔔 ${a.sym} crossed ${fmt(a.price, dec)}`, 'good');
      store.note('alert', `Alert hit · ${a.sym} crossed ${fmt(a.price, dec)}`, `Price now ${fmt(price, dec)}`, a.sym);
    };
    store.load('live'); draw.load(); setSt(loadSettings());
    try { if (localStorage.getItem('papertrader.noside')) setNoside(true); } catch { /* */ }
    spot.start(); feed.start();
    return () => { feed.stop(); spot.stop(); };
  }, [store, feed, spot, draw]);

  useEffect(() => watch.resume(), []);   // a running indicator watch carries on across reloads
  useEffect(() => { try { localStorage.setItem('papertrader.noside', noside ? '1' : ''); } catch { /* */ } }, [noside]);
  const price = feed.mkt.price;
  useEffect(() => { if (price != null) document.title = `${fmt(price, 0)} · ${feed.fs.sym} Paper Trader`; });

  /* ---------- actions ---------- */
  function open(side: Side, tpl?: Template, explicit?: { tp: number | null; sl: number | null }) {
    const px = feed.mkt.price;
    if (px == null || feed.mode === 'connecting') return store.toast('Waiting for a price…', 'bad');
    const { sym, dec } = feed.fs, L = tpl ? tpl.lev : lev, M = tpl ? tpl.margin : parseFloat(margin);
    const liq = liqPrice(side, px, L), auto = tpl ?? (tpsl.mode === 'auto' ? tpsl : null);
    let tp: number | null = null, sl: number | null = null;
    if (explicit) { tp = explicit.tp; sl = explicit.sl; }
    else if (auto) { const lv = autoLevels(side, px, liq, auto.sl, auto.rr); tp = lv.tp; sl = lv.sl; }
    else if (tpsl.mode === 'manual') { tp = parseFloat(tpsl.manualTp) || null; sl = parseFloat(tpsl.manualSl) || null; }
    const r = (x: number | null) => (x == null ? null : Number(x.toFixed(dec)));
    const id = store.open({ sym, side, price: px, lev: L, margin: M, tp: r(tp), sl: r(sl) });
    if (id != null) { setView('futures'); if (!explicit || explicit.tp != null) chart.current?.focus(id); }   // an instant trade leaves the view alone
  }
  function changeSymbol(s: string) {
    if (s === feed.fs.sym) return;
    const other = store.getSnapshot().positions.find(p => p.sym !== s);
    if (other) return store.toast(`Close your ${other.sym} trade first. One symbol at a time.`, 'bad');
    feed.setSymbol(s);
  }
  function toggleFull() {
    const on = !full; setFull(on);
    try { if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); } catch { /* */ }
  }
  const act = useRef({ open, toggleFull, setNoside, full, view, st, setSettings });
  act.current = { open, toggleFull, setNoside, full, view, st, setSettings };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) || act.current.view !== 'futures') return;
      const k = e.key.toLowerCase(), a = act.current;
      if (k === 't') a.setNoside(v => !v); else if (k === 'f') a.toggleFull();
      else if (k === 'p') a.setSettings({ panel: !a.st.panel });
      else if (k === 'c') chart.current?.center(); else if (k === 'r') chart.current?.reset();
      else if (k === 'l') a.open('long'); else if (k === 's') a.open('short');
      else if (k === 'escape' && a.full) setFull(false);
    };
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    window.addEventListener('keydown', onKey); document.addEventListener('fullscreenchange', onFs);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); };
  }, []);

  const hasPos = acct.positions.some(p => p.sym === feed.fs.sym);

  return (
    <ServicesCtx.Provider value={svc}>
      <div id="app" className={(noside ? 'noside ' : '') + (full ? 'full' : '')}>
        <TopBar feed={feed} acct={acct} view={view} setView={setView} onSymbol={changeSymbol} themePref={themePref}
          store={store} onMove={() => setModal({ kind: 'move' })} onAdd={() => setModal({ kind: 'add' })} />

        {view === 'futures' ? (
          <main id="body">
            <section id="left">
              <div id="toolbar">
                <div className="seg">{TFS.map(t => <button key={t.k} className={feed.tf.k === t.k ? 'on' : ''} onClick={() => feed.setTf(t)}>{t.k}</button>)}</div>
                <div className="sep" />
                <select className="tbsel" value={st.type} onChange={e => setSettings({ type: e.target.value as ChartSettings['type'] })} title="Chart type">{CHART_TYPES.map(t => <option key={t.k} value={t.k}>{t.label}</option>)}</select>
                <div className="seg">
                  <button className={st.log ? 'on' : ''} title="Logarithmic price scale" onClick={() => setSettings({ log: !st.log })}>log</button>
                  <button className={st.autoScale ? 'on' : ''} title="Auto scale (drag the price axis to scale manually)" onClick={() => setSettings({ autoScale: !st.autoScale })}>auto</button>
                  <button className={st.pct ? 'on' : ''} title="Percent scale (change since the first visible candle)" onClick={() => setSettings({ pct: !st.pct })}>%</button>
                </div>
                <select className="tbsel" value="" title="Indicator presets" onChange={e => { const x = PRESETS.find(v => v.k === e.target.value); if (x) setSettings({ show: { ...x.show } }); e.target.blur(); }}>
                  <option value="" disabled>ƒ Presets</option>{PRESETS.map(x => <option key={x.k} value={x.k}>{x.label}</option>)}
                </select>
                <div className="sep" />
                <button className="ghost" onClick={() => chart.current?.reset()}>Reset view<span className="kbd">R</span></button>
                <button className="ghost" onClick={() => chart.current?.center()}>◎ Center trade<span className="kbd">C</span></button>
                <span className="grow2" />
                <button className={'ghost' + (st.panel ? ' act' : '')} onClick={() => setSettings({ panel: !st.panel })}>⚙ Controls<span className="kbd">P</span></button>
                <button className="ghost" onClick={() => setNoside(v => !v)}>◧ Trade panel<span className="kbd">T</span></button>
                <button className="ghost" onClick={toggleFull}>{full ? '⮌ Exit full screen' : '⛶ Full screen'}<span className="kbd">F</span></button>
              </div>
              <div id="chartRow">
                <DrawToolbar draw={draw} sym={feed.fs.sym} onSnapshot={() => chart.current?.snapshot()} />
                <Chart ref={chart} feed={feed} store={store} draw={draw} positions={acct.positions} history={acct.history} settings={st} setSettings={setSettings} theme={theme}
                  leverage={lev} setLev={setLev} margin={margin} setMargin={setMargin}
                  onInstant={side => open(side, undefined, { tp: null, sl: null })} resetKey={`${feed.fs.sym}|${feed.tf.k}`}>
                  <PropsBar draw={draw} onTrade={(side, _entry, tp, sl) => open(side, undefined, { tp, sl })} />
                </Chart>
                {st.panel && <Resizer target="controls" cssVar="--controls-w" min={220} max={560} label="Drag to resize the controls" />}
                {st.panel && <ControlsPanel settings={st} setSettings={setSettings} draw={draw} sym={feed.fs.sym} dec={feed.fs.dec} feed={feed} onSnapshot={() => chart.current?.snapshot()} onCsv={() => chart.current?.exportCsv()} />}
              </div>
              <PositionsPanel store={store} feed={feed} acct={acct} onFocus={id => chart.current?.focus(id)} />
            </section>
            <button className="sidegrip" onClick={() => setNoside(v => !v)} aria-expanded={!noside} aria-controls="side"
              aria-label={noside ? 'Show side panel' : 'Hide side panel'} title={(noside ? 'Show' : 'Hide') + ' side panel (T)'}><span aria-hidden="true">{noside ? '‹' : '›'}</span></button>
            <Resizer target="side" cssVar="--side-w" min={280} max={560} label="Drag to resize the trade panel" />
            <OrderPanel feed={feed} acct={acct} lev={lev} setLev={setLev} margin={margin} setMargin={setMargin}
              tpsl={tpsl} setTpsl={setTpsl} onOpen={open} />
          </main>
        ) : view === 'watch' ? (
          <Watch coin={feed.fs.sym} />
        ) : (
          <Portfolio store={store} spot={spot} onMove={() => setModal({ kind: 'move' })} onAdd={() => setModal({ kind: 'add' })} onTrade={(sym, side) => setModal({ kind: 'trade', sym, side })} />
        )}

        {modal?.kind === 'add' && <AddFundsModal store={store} onClose={() => setModal(null)} />}
        {modal?.kind === 'move' && <MoveMoneyModal store={store} initial={modal.dir} onClose={() => setModal(null)} />}
        {modal?.kind === 'trade' && <TradeModal store={store} spot={spot} sym={modal.sym} initial={modal.side} onClose={() => setModal(null)} onMove={() => setModal({ kind: 'move' })} />}
        <div id="toast" className={toast ? 'show ' + toast.kind : ''}>{toast?.msg}</div>
        {hasPos && view === 'portfolio' && <button className="floatback" onClick={() => setView('futures')}>◎ Open futures trade running · back to chart</button>}
      </div>
    </ServicesCtx.Provider>
  );
}
