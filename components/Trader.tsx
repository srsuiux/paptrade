'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Tour from './Tour';
import { endSession } from '@/lib/session';
import { signOutLocal } from '@/lib/localdb';
import Chart, { type ChartHandle } from './Chart';
import ControlsPanel from './ControlsPanel';
import DrawToolbar from './DrawToolbar';
import { AddFundsModal } from './Modals';
import OrderPanel from './OrderPanel';
import PositionsPanel from './PositionsPanel';
import PropsBar from './PropsBar';
import Logo from './Logo';
import Icon from './Icon';
import Resizer from './Resizer';
import Watchlist from './Watchlist';
import NotesPane from './NotesPane';
import ChartGrid from './ChartGrid';
import Replay from './Replay';
import Analyst from './Analyst';
import BalanceMenu from './BalanceMenu';
import { SettingsHost } from './AiSettings';
import { assetUrl, marketOf, openChart, readAddress } from '@/lib/popout';
import { addCoin, validateCoin, validateStock } from '@/lib/customCoins';
import { ReplayBook, ReplayFeed, WARMUP } from '@/lib/replay';
import { DEFAULT_VIEW, type ViewState } from './TopBar';
import { usePersisted } from '@/lib/persist';
import TopBar from './TopBar';
import { watch } from '@/lib/watch';
import { CHART_TYPES, DEFAULT_SETTINGS, PRESETS, loadSettings, saveSettings, type ChartSettings } from '@/lib/settings';
import { TFS, futOf, type FutSym } from '@/lib/config';

const RANGES: [string, number][] = [['1D', 1], ['3D', 3], ['1W', 7], ['1M', 30]];
import { DrawStore } from '@/lib/drawStore';
import { autoLevels, liqPrice } from '@/lib/engine';
import { fmt } from '@/lib/format';
import { ServicesCtx, useAccount, useDraw, useFeed, useSpot, type Services } from '@/lib/hooks';
import { MarketFeed, PriceWatch } from '@/lib/market';
import { SpotPrices } from '@/lib/spot';
import { AccountStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { playAlert, unlockAudio } from '@/lib/alertSound';
import type { Side, Template, TpSl } from '@/lib/types';

export default function Trader({ user }: { user: string }) {
  const router = useRouter();
  const [svc] = useState<Services>(() => ({ store: new AccountStore(), feed: new MarketFeed(), spot: new SpotPrices(), draw: new DrawStore() }));
  const { store, feed, spot, draw } = svc;
  const acct = useAccount(store);
  useFeed(feed); useSpot(spot); useDraw(draw);
  const { pref: themePref, theme } = useTheme();

  const chart = useRef<ChartHandle>(null);
  // bar replay has its own candles, trades and drawings, all in memory
  const [replay, setReplay] = useState<null | { feed: ReplayFeed; book: ReplayBook; draw: DrawStore }>(null);
  const replaying = useRef(false); replaying.current = !!replay;
  const [popout, setPopout] = useState(false);   // this tab was opened to show one chart
  const [routed, setRouted] = useState(false);   // the address has been read, so it may now be written
  // the watchlist column: remembered for the main screen, closed to begin with in a chart tab
  const [listSaved, setListSaved] = usePersisted('watchlist.open', true);
  const [listInTab, setListInTab] = useState(false);
  const listOpen = popout ? listInTab : listSaved;
  const toggleList = () => (popout ? setListInTab(v => !v) : setListSaved(v => !v));
  const [notesOpen, setNotesOpen] = usePersisted('notes.open', false);
  const [layout, setLayout] = usePersisted<'single' | 'grid'>('layout', 'single');
  const [gridTfs, setGridTfs] = usePersisted<string[]>('grid.tfs', ['1m', '5m', '15m', '1h']);
  const [vw, setVw] = usePersisted<ViewState>('view', DEFAULT_VIEW);
  const [view, setView] = useState<'futures' | 'portfolio' | 'watch'>('futures');
  const [st, setSt] = useState<ChartSettings>(DEFAULT_SETTINGS);
  const [lev, setLev] = useState(25);
  const [margin, setMargin] = useState('50');
  const [tpsl, setTpsl] = useState<TpSl>({ mode: 'auto', sl: 0.8, rr: 3, manualSl: '', manualTp: '' });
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
    feed.keepReal = () => !store.simulated && store.getSnapshot().positions.length > 0;   // simulated prices bring their own account, which would hide these trades
    draw.onAlert = (a, price) => {
      const dec = feed.fs.dec;
      show(`🔔 ${a.sym} crossed ${fmt(a.price, dec)}`, 'good'); playAlert();
      store.note('alert', `Alert hit · ${a.sym} crossed ${fmt(a.price, dec)}`, `Price now ${fmt(price, dec)}`, a.sym);
    };
    unlockAudio();
    store.load('live'); draw.load(); setSt(loadSettings());
    const offStore = store.listenOtherWindows(), offDraw = draw.listenOtherWindows();   // keep two windows in step
    // open the asset and timeframe named in the address; a chart tab also gets its stretch of candles
    const want = readAddress(window.location.pathname, window.location.search);
    let offView = () => {}, gone = false;
    if (want.tf) feed.tf = want.tf;
    if (want.popout) {
      setPopout(true);
      const view = want.popout.view;
      if (view) offView = feed.subscribe(() => { if (feed.mode !== 'connecting' && feed.candles.length && chart.current) { offView(); chart.current.restore(view); } });
    }
    const begin = (asked: FutSym | undefined) => {
      if (gone) return;
      // the asked-for market; otherwise the newest open trade's
      const held = store.getSnapshot().positions.at(-1)?.sym;
      feed.fs = asked ?? (held ? futOf(held) : feed.fs);
      feed.start(); setRouted(true);
    };
    const known = want.sym ? marketOf(want.sym) : undefined;
    if (!want.sym || known) begin(known);
    else {
      // a shared link to a market added by someone else: check it exists, then add it here too
      const sym = want.sym;
      (async () => {
        let found = want.stock ? await validateStock(sym) : await validateCoin(sym);
        if (!found.ok && !want.stock) found = await validateStock(sym);
        if (found.ok) addCoin(found.coin); else show(`Could not open ${sym}. ${found.error}`, 'bad');
        begin(marketOf(sym));
      })();
    }
    spot.start();
    return () => { gone = true; offView(); feed.stop(); spot.stop(); offStore(); offDraw(); };
  }, [store, feed, spot, draw]);

  // open trades on other markets keep live prices, so their stops, targets and liquidations still fire
  const [others] = useState(() => new PriceWatch());
  const away = store.simulated ? '' : [...new Set(acct.positions.map(p => p.sym))].filter(s => s !== feed.fs.sym).sort().join(',');
  useEffect(() => {
    others.onPrice = (s, p) => { if (!store.simulated) store.onPrice(s, p); };
    others.onLost = s => { delete store.last[s]; };
    others.sync(away ? away.split(',') : []);
  }, [others, store, away]);
  useEffect(() => () => others.stop(), [others]);

  useEffect(() => watch.resume(), []);   // a running indicator watch carries on across reloads
  const price = feed.mkt.price;
  useEffect(() => { if (replay) document.title = 'Replay · paptrade'; else if (price != null) document.title = `${fmt(price, price < 100 ? feed.fs.dec : 0)} · ${feed.fs.sym}${popout ? ' ' + feed.tf.k : ''} paptrade`; });   // no live price while replaying

  // the address follows the asset and timeframe on screen
  useEffect(() => { if (routed) window.history.replaceState(null, '', assetUrl(feed.fs.sym, feed.tf.k, popout)); }, [routed, popout, feed, feed.fs.sym, feed.tf.k]);
  const shown = popout ? 'single' : layout;   // a chart tab never changes the saved layout

  /* ---------- actions ---------- */
  function startReplay() {
    const cs = feed.candles;
    if (feed.mode !== 'live') return store.toast('Replay needs real candles. Wait for the connection.', 'bad');
    if (cs.length < WARMUP + 100) return store.toast('Still loading history. Try again in a moment.');
    const from = WARMUP + Math.random() * Math.max(0, cs.length - WARMUP - 200);
    const f = new ReplayFeed(feed.fs, feed.tf, cs, from), d = new DrawStore(false);
    d.onAlert = a => store.toast(`🔔 Replay crossed ${fmt(a.price, f.fs.dec)}`, 'good');
    setSettings({ panel: false });
    setReplay({ feed: f, book: new ReplayBook(f, (m, k) => store.toast(m, k)), draw: d });
  }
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
  function changeSymbol(s: string) { feed.setSymbol(s); }
  /** Show a trade on the chart, opening its market first when another one is on screen. */
  function focusTrade(id: number) {
    const p = store.getSnapshot().positions.find(x => x.id === id); if (!p) return;
    if (p.sym === feed.fs.sym) return chart.current?.focus(id);
    if (replay) setReplay(null);
    feed.setSymbol(p.sym);
    const off = feed.subscribe(() => {
      if (feed.fs.sym !== p.sym) return off();
      if (feed.mode === 'live' && feed.candles.length) { off(); setTimeout(() => chart.current?.focus(id), 0); }
    });
  }
  function toggleFull() {
    const on = !full; setFull(on);
    try { if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); } catch { /* */ }
  }
  const act = useRef({ open, toggleFull, full, view, st, setSettings });
  act.current = { open, toggleFull, full, view, st, setSettings };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)) || act.current.view !== 'futures') return;
      const k = e.key.toLowerCase(), a = act.current;
      if (k === 'f') a.toggleFull();
      else if (k === 'p') a.setSettings({ panel: !a.st.panel });
      else if (k === 'c') chart.current?.center(); else if (k === 'r') chart.current?.reset();
      else if (k === 'l' && !replaying.current) a.open('long'); else if (k === 's' && !replaying.current) a.open('short');
      else if (k === 'escape') { if (a.full) setFull(false); a.setSettings({ panel: false }); }
    };
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    window.addEventListener('keydown', onKey); document.addEventListener('fullscreenchange', onFs);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); };
  }, []);

  const hasPos = acct.positions.some(p => p.sym === feed.fs.sym);

  return (
    <ServicesCtx.Provider value={svc}>
      <div id="app" className={(st.panel ? '' : 'nopanel ') + Object.entries(vw).filter(([, on]) => !on).map(([k]) => 'hide-' + k + ' ').join('') + (full ? 'full ' : '') + (replay ? 'replaying hide-positions ' : '') + (listOpen ? '' : 'nowatch')}>
        <header id="top">
          <Link href="/practice-trade" className="brandmark" title="All markets"><Logo size={24} /><b>paptrade</b></Link>
          <Link href="/practice-trade" className="ghost marketslink">← Markets</Link>
          {popout ? <span className="muted">{feed.fs.sym} · {feed.tf.k} chart</span> : <div className="seg" role="group" aria-label="Chart layout">
            <button className={layout === 'single' ? 'on' : ''} title="One chart" onClick={() => { setReplay(null); setLayout('single'); }}>One chart</button>
            <button className={layout === 'grid' ? 'on' : ''} title="Four timeframes at once (2×2)" onClick={() => { setReplay(null); setLayout('grid'); }}>4 charts</button>
          </div>}
          <div className="headbal"><BalanceMenu store={store} acct={acct} onAdd={() => setModal({ kind: 'add' })} /></div>
          <Link href="/trade-practice-gamified" className="questlink" title="Trade Quest: practise BTC-PERP and ETH-PERP calls as a game">🏆 Trade Quest</Link>
        </header>

        {view === 'futures' ? (
          <main id="body">
            <section id="left">
              <div id="toolbar">
                {shown === 'single' && !replay && <select className="tbsel" value={feed.tf.k} title="Timeframe" aria-label="Timeframe" onChange={e => { const t = TFS.find(v => v.k === e.target.value); if (t) feed.setTf(t); }}>{TFS.map(t => <option key={t.k} value={t.k}>{t.k}</option>)}</select>}
                <div className="seg" role="group" aria-label="Time range">
                  {RANGES.map(([k, days]) => <button key={k} title={`Show the last ${k}`} onClick={() => chart.current?.range(days)}>{k}</button>)}
                </div>
                <button className={'ghost' + (replay ? ' act' : '')} aria-pressed={!!replay} title="Step through past candles and practise on them" onClick={e => { e.currentTarget.blur(); if (replay) setReplay(null); else startReplay(); }}>⏪ Replay</button>
                {shown === 'single' && !replay && <button className="ghost" title="Open this chart in a new browser tab" onClick={() => openChart(feed.fs.sym, feed.tf.k, chart.current?.view())}>↗ New tab</button>}
                <div className="sep" />
                <select className="tbsel" value={st.type} onChange={e => setSettings({ type: e.target.value as ChartSettings['type'] })} title="Chart type">{CHART_TYPES.map(t => <option key={t.k} value={t.k}>{t.label}</option>)}</select>
                <select className="tbsel" value="" title="Price scale options" aria-label="Price scale" onChange={e => { const k = e.target.value as 'log' | 'autoScale' | 'pct'; if (k) setSettings({ [k]: !st[k] }); e.target.blur(); }}>
                  <option value="" disabled>Scale</option>
                  <option value="log">{st.log ? '✓ ' : ''}Log</option>
                  <option value="autoScale">{st.autoScale ? '✓ ' : ''}Auto</option>
                  <option value="pct">{st.pct ? '✓ ' : ''}%</option>
                </select>
                <select className="tbsel" value="" title="Indicator presets" onChange={e => { const x = PRESETS.find(v => v.k === e.target.value); if (x) setSettings({ show: { ...x.show } }); e.target.blur(); }}>
                  <option value="" disabled>ƒ Presets</option>{PRESETS.map(x => <option key={x.k} value={x.k}>{x.label}</option>)}
                </select>
                <span className="grow2" />
                <div className="tbgroup" role="group" aria-label="Chart">
                  <button className="ghost" onClick={() => chart.current?.reset()}>Reset view<span className="kbd">R</span></button>
                  <button className="ghost" onClick={() => chart.current?.center()}>◎ Center trade<span className="kbd">C</span></button>
                  <button className={'ghost' + (st.panel ? ' act' : '')} aria-expanded={st.panel} onClick={() => setSettings({ panel: !st.panel })}>⚙ Chart settings<span className="kbd">P</span></button>
                </div>
              </div>
              <div id="chartRow">
                {notesOpen && !popout && <NotesPane onClose={() => setNotesOpen(false)} />}
                {notesOpen && !popout && <Resizer target="notes" cssVar="--notes-w" min={320} max={1400} label="Drag to resize the notes" />}
                <DrawToolbar draw={replay?.draw ?? draw} sym={feed.fs.sym} onSnapshot={() => chart.current?.snapshot()}>
                  <TopBar feed={feed} acct={acct} store={store} draw={draw} themePref={themePref}
          onAdd={() => setModal({ kind: 'add' })}
          notesOpen={notesOpen} onNotes={() => setNotesOpen(v => !v)}
          view={vw} onView={k => setVw(v => ({ ...v, [k]: !v[k] }))} layout={layout} onLayout={setLayout}
          onResetView={() => { setVw(DEFAULT_VIEW); setLayout('single'); setNotesOpen(false); }}
          full={full} onFull={toggleFull}
          user={user} onSignOut={async () => { await signOutLocal(); endSession(); router.replace('/'); }} />
                </DrawToolbar>
                {replay ? (
                  <Replay {...replay} settings={st} setSettings={setSettings} theme={theme} leverage={lev} setLev={setLev} margin={margin} setMargin={setMargin} chartRef={chart} onExit={() => setReplay(null)} />
                ) : shown === 'grid' ? (
                  <ChartGrid feed={feed} store={store} draw={draw} positions={acct.positions} history={acct.history} settings={st} setSettings={setSettings} theme={theme}
                    leverage={lev} setLev={setLev} margin={margin} setMargin={setMargin} onInstant={side => open(side, undefined, { tp: null, sl: null })}
                    tfs={gridTfs} setTfs={setGridTfs} chartRef={chart} propsBar={<PropsBar draw={draw} onTrade={(side, _entry, tp, sl) => open(side, undefined, { tp, sl })} />} />
                ) : (
                <Chart ref={chart} feed={feed} store={store} draw={draw} positions={acct.positions} history={acct.history} settings={st} setSettings={setSettings} theme={theme}
                  leverage={lev} setLev={setLev} margin={margin} setMargin={setMargin}
                  onInstant={side => open(side, undefined, { tp: null, sl: null })} resetKey={`${feed.fs.sym}|${feed.tf.k}`}>
                  <PropsBar draw={draw} onTrade={(side, _entry, tp, sl) => open(side, undefined, { tp, sl })} />
                </Chart>
                )}
              </div>
              <PositionsPanel store={store} feed={feed} acct={acct} onFocus={focusTrade} />
            </section>
            <Watchlist feed={feed} acct={acct} store={store} draw={draw} onSymbol={changeSymbol}>
              <OrderPanel feed={feed} acct={acct} lev={lev} setLev={setLev} margin={margin} setMargin={setMargin}
              tpsl={tpsl} setTpsl={setTpsl} onOpen={open} />
            </Watchlist>
            <div className="scrim scrimR" onClick={() => setSettings({ panel: false })} aria-hidden="true" />
            <Analyst hidden={!!replay || full} acct={acct} store={store} sym={feed.fs.sym} tf={feed.tf.k} price={feed.mkt.price} blocked={feed.mode !== 'live'} />
            <ControlsPanel settings={st} setSettings={setSettings} draw={draw} sym={feed.fs.sym} dec={feed.fs.dec} feed={feed} onSnapshot={() => chart.current?.snapshot()} onCsv={() => chart.current?.exportCsv()} />
          </main>
        ) : null}

        {modal?.kind === 'add' && <AddFundsModal store={store} onClose={() => setModal(null)} />}
        {!replay && !full && <button className="wlfab" onClick={toggleList} aria-pressed={listOpen} title={listOpen ? 'Close the watchlist' : 'Open the watchlist'} aria-label={listOpen ? 'Close the watchlist' : 'Open the watchlist'}><Icon n="sidebar" size={22} /></button>}
        <SettingsHost />
        <Tour />
        <div id="toast" className={toast ? 'show ' + toast.kind : ''}>{toast?.msg}</div>
      </div>
    </ServicesCtx.Provider>
  );
}
