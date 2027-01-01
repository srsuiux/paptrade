'use client';
import { useEffect, useRef, useState } from 'react';
import { Bot, Camera, GitCompareArrows, History, Maximize, Palette, Settings, SquareFunction } from 'lucide-react';
import BellIcon from './BellIcon';
import BotPanel from './BotPanel';
import Chart, { type ChartHandle } from './Chart';
import ControlsPanel from './ControlsPanel';
import DrawToolbar from './DrawToolbar';
import JcIcon from './JcIcon';
import JcTrade, { useJcWallet } from './JcTrade';
import PropsBar from './PropsBar';
import Replay from './Replay';
import ThemePicker from './ThemePicker';
import { themeOf } from '@/lib/chartThemes';
import { AlertList, IndicatorSearch, SymbolSearch } from './ChartDialogs';
import LocalDbGate from './LocalDbGate';
import '@/lib/customCoins';   // puts the coins you added back into the market list
import { playAlert, unlockAudio } from '@/lib/alertSound';
import { FUT_SYMS, TFS, type FutSym } from '@/lib/config';
import { DrawStore } from '@/lib/drawStore';
import { fmt } from '@/lib/format';
import { useDraw, useFeed } from '@/lib/hooks';
import { usePersisted } from '@/lib/persist';
import { ReplayBook, ReplayFeed, WARMUP } from '@/lib/replay';
import { paramsOf, studyOf } from '@/lib/studies';
import { MarketFeed, PriceWatch } from '@/lib/market';
import { CHART_TYPES, DEFAULT_SETTINGS, PRESETS, loadSettings, saveSettings, type ChartSettings } from '@/lib/settings';
import { setThemePref, useTheme, type ThemePref } from '@/lib/theme';

const listed = (f: FutSym) => f.cat === 'Crypto' || f.cat === 'Metals';
const noop = () => {};
const none: never[] = [];
const MAX_PANES = 4;
const NAME = 'freecoinbase-chart';
// each range opens on the timeframe that suits it
const RANGES: [string, string, () => number][] = [
  ['1D', '1m', () => 1], ['5D', '5m', () => 5], ['1M', '30m', () => 30], ['3M', '1h', () => 91], ['6M', '4h', () => 182],
  ['YTD', '1D', () => Math.max(10, (Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86400000)],
  ['1Y', '1D', () => 365], ['5Y', '1D', () => 1826], ['All', '1D', () => 7300],
];
const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };

export default function ChartOnly({ user }: { user: string | null }) {
  return <LocalDbGate user={user} fallback={<div className="skalone" />}><Screen /></LocalDbGate>;
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const off = -now.getTimezoneOffset(), zone = `UTC${off < 0 ? '−' : '+'}${Math.floor(Math.abs(off) / 60)}${Math.abs(off) % 60 ? ':' + Math.abs(off) % 60 : ''}`;
  return <span className="clock">{now.toLocaleTimeString([], { hour12: false })} {zone}</span>;
}

/** One market's chart, its tools and the /jc wallet. The app's other practice balance is never opened here. */
function Screen() {
  const [feed] = useState(() => new MarketFeed());
  const [draw] = useState(() => new DrawStore());
  const [st, setSt] = useState<ChartSettings>(DEFAULT_SETTINGS);
  const [toast, setToast] = useState<{ msg: string; kind: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chart = useRef<ChartHandle>(null);
  const { theme, pref } = useTheme();
  const [savedTheme, setSavedTheme] = usePersisted('chart.theme', '');
  const [picking, setPicking] = useState<null | { pref: ThemePref }>(null), [preview, setPreview] = useState('');
  // a colour theme applies only on its own light or dark base, so changing that elsewhere in the app still works
  const saved = themeOf(preview || savedTheme), look = saved && saved.base === theme ? saved : themeOf(theme)!;
  const showTheme = (k: string) => { setPreview(k); const t = themeOf(k)!; if (t.base !== theme) setThemePref(t.base); };
  const [lev, setLev] = useState(25), [margin, setMargin] = useState('50');   // used by replay's practice trades only
  useFeed(feed); useDraw(draw);
  const [studyParams, setStudyParams] = usePersisted<Record<string, number[]>>('chart.studyParams', {});
  const [bot, setBot] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [favs, setFavs] = usePersisted<string[]>('chart.favs', []);
  const [studies, setStudies] = usePersisted<string[]>('chart.studies', []);
  const [dialog, setDialog] = useState<null | 'symbol' | 'compare' | 'indicators' | 'alerts'>(null);
  const [compare, setCompare] = useState<MarketFeed | null>(null);
  useEffect(() => () => compare?.stop(), [compare]);
  // bar replay has its own candles, trades and drawings, all in memory
  const [replay, setReplay] = useState<null | { feed: ReplayFeed; book: ReplayBook; draw: DrawStore }>(null);

  const [say] = useState(() => (msg: string, kind?: string) => { setToast({ msg, kind: kind ?? '' }); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), 3200); });
  const wallet = useJcWallet(say);
  // what the chart's trade cards and draggable lines do
  const [store] = useState(() => ({ toast: say, note: noop }));
  const trade = {
    ...store,
    setLevel: (id: number, k: 'tp' | 'sl', v: number | null) => { wallet.call({ action: 'level', id, k, v }); },
    close: (id: number) => { wallet.call({ action: 'close', id }); },
    closePart: (id: number, pct: number) => { wallet.call({ action: 'close', id, pct }); },
    setTpPct: (id: number, pct: number) => { wallet.call({ action: 'tpPct', id, pct }); },
  };

  // the theme colours the candles too, unless you have chosen your own candle colours
  const shown = { ...st, upColor: st.upColor === DEFAULT_SETTINGS.upColor ? look.up : st.upColor, dnColor: st.dnColor === DEFAULT_SETTINGS.dnColor ? look.dn : st.dnColor };
  const setSettings = (p: Partial<ChartSettings>) => setSt(s => { const n = { ...s, ...p }; saveSettings(n); return n; });

  useEffect(() => {
    // simulated prices must never set off, and so use up, a saved alert
    feed.onPrice = (s, p) => { if (feed.mode === 'live') draw.checkAlerts(s, p); };
    draw.onAlert = a => { store.toast(`${a.sym} crossed ${fmt(a.price, FUT_SYMS.find(f => f.sym === a.sym)?.dec ?? 2)}`, 'good'); playAlert(); };
    unlockAudio(); draw.load(); setSt(loadSettings());
    const off = draw.listenOtherWindows();
    const q = new URLSearchParams(window.location.search);
    feed.fs = FUT_SYMS.find(f => listed(f) && f.sym === q.get('asset')?.toUpperCase()) ?? FUT_SYMS[0];
    feed.tf = TFS.find(t => t.k.toLowerCase() === q.get('tf')?.toLowerCase()) ?? TFS.find(t => t.k === '15m')!;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setDialog('symbol'); return; }
      const el = document.activeElement as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))) return;
      const k = e.key.toLowerCase();
      if (k === '/') { e.preventDefault(); setDialog('indicators'); }
      else if (k === 'r') chart.current?.reset();
      else if (k === 'f') toggleFull();
      else if (k === 'p') setSt(s => { const n = { ...s, panel: !s.panel }; saveSettings(n); return n; });
    };
    window.addEventListener('keydown', onKey);
    feed.start();
    return () => { feed.stop(); off(); window.removeEventListener('keydown', onKey); };
  }, [feed, draw, store]);

  // alerts on other markets need those prices too
  const [others] = useState(() => new PriceWatch());
  const away = [...new Set(draw.alerts.map(a => a.sym))].filter(s => s !== feed.fs.sym).sort().join(',');
  useEffect(() => { others.onPrice = (s, p) => draw.checkAlerts(s, p); others.sync(away ? away.split(',') : []); }, [others, draw, away]);
  useEffect(() => () => others.stop(), [others]);

  const { price, chg24, high24, low24 } = feed.mkt;
  useEffect(() => { document.title = price == null ? NAME : `${feed.fs.sym} ${fmt(price, feed.fs.dec)} · ${NAME}`; });

  const address = (sym: string, tf: string) => window.history.replaceState(null, '', `/jc?asset=${sym.toLowerCase()}&tf=${tf.toLowerCase()}`);

  function pickSymbol(sym: string) { setDialog(null); setReplay(null); address(sym, feed.tf.k); feed.setSymbol(sym); if (compare?.fs.sym === sym) setCompare(null); }
  function pickCompare(sym: string) {
    setDialog(null);
    const f = new MarketFeed(); f.fs = FUT_SYMS.find(x => x.sym === sym)!; f.tf = feed.tf;
    f.onMode = m => { if (m === 'demo') { store.toast(`No live prices for ${sym}, so it cannot be compared.`, 'bad'); setCompare(null); } };
    setCompare(f); f.start();
  }
  async function pickTf(k: string) {
    const t = TFS.find(v => v.k === k)!;
    if (t === feed.tf) return;
    setReplay(null); address(feed.fs.sym, t.k); compare?.setTf(t); await feed.setTf(t);
  }
  async function showRange(tf: string, days: number) {
    setReplay(null); await pickTf(tf);
    setTimeout(() => chart.current?.range(days), 60);   // after the new timeframe has settled on screen
  }
  function toggleReplay() {
    if (replay) return setReplay(null);
    const cs = feed.candles;
    if (feed.mode !== 'live') return store.toast('Replay needs real candles. Wait for the connection.', 'bad');
    if (cs.length < WARMUP + 100) return store.toast('Still loading history. Try again in a moment.');
    const f = new ReplayFeed(feed.fs, feed.tf, cs, WARMUP + Math.random() * Math.max(0, cs.length - WARMUP - 200)), d = new DrawStore(false);
    d.onAlert = a => store.toast(`Replay crossed ${fmt(a.price, f.fs.dec)}`, 'good');
    setSettings({ panel: false }); setCompare(null);
    setReplay({ feed: f, book: new ReplayBook(f, store.toast), draw: d });
  }
  const toggleStudy = (k: string) => {
    if (!studies.includes(k) && studyOf(k)?.pane && studies.filter(x => studyOf(x)?.pane).length >= MAX_PANES)
      return store.toast(`${MAX_PANES} extra panes at most, so each stays readable. Remove one first.`);
    setStudies(v => (v.includes(k) ? v.filter(x => x !== k) : [...v, k]));
  };
  const markets = FUT_SYMS.filter(listed).sort((a, b) => Number(b.cat === 'Metals') - Number(a.cat === 'Metals'));   // the few metals first

  return (
    <div id="app" className={'solo' + (st.panel ? '' : ' nopanel')} style={{ ...look.vars, background: 'var(--bg)', color: 'var(--text)' }}>
      <header id="top">
        <button className="symbtn" title={`${feed.fs.name} · search markets (Ctrl+K)`} onClick={() => setDialog('symbol')}><b>{feed.fs.sym}</b><small>{feed.fs.name}</small><span>▾</span></button>
        <div className="quote">
          {!replay && price != null ? <><b>{fmt(price, feed.fs.dec)}</b>{chg24 != null && <span className={chg24 >= 0 ? 'up' : 'dn'}>{chg24 >= 0 ? '+' : ''}{chg24.toFixed(2)}%</span>}</> : <span className="muted">{replay ? 'Replay' : '…'}</span>}
        </div>
        <span className="jcsep" />
        <select className="tbsel" value={feed.tf.k} title="Timeframe" aria-label="Timeframe" onChange={e => { pickTf(e.target.value); e.target.blur(); }}>{TFS.map(t => <option key={t.k} value={t.k}>{t.k}</option>)}</select>
        <span className="jcsep" />
        <select className="tbsel" value={st.type} title="Chart type" aria-label="Chart type" onChange={e => { setSettings({ type: e.target.value as ChartSettings['type'] }); e.target.blur(); }}>{CHART_TYPES.map(t => <option key={t.k} value={t.k}>{t.label}</option>)}</select>
        <button className="nbtn" title="Indicators ( / )" onClick={() => setDialog('indicators')}><SquareFunction size={16} /><span>Indicators</span></button>
        <button className="nbtn" title="Compare with another market" disabled={!!replay} onClick={() => setDialog('compare')}><GitCompareArrows size={16} /><span>Compare</span></button>
        {compare && <button className="chip" title="Stop comparing" onClick={() => setCompare(null)}>{compare.fs.sym} ✕</button>}
        <button className="nbtn" title="Price alerts on all markets" disabled={!!replay} onClick={() => setDialog('alerts')}><BellIcon /><span>Alerts</span>{draw.alerts.length > 0 && <i>{draw.alerts.length}</i>}</button>
        <button className={'nbtn' + (replay ? ' act' : '')} title="Step through past candles" aria-pressed={!!replay} onClick={e => { e.currentTarget.blur(); toggleReplay(); }}><History size={16} /><span>Replay</span></button>
        <button className={'nbtn' + (bot && !replay ? ' act' : '')} title="Long / short bot: every indicator, tested on past candles" aria-pressed={bot && !replay} disabled={!!replay} onClick={() => setBot(v => !v)}><Bot size={16} /><span>Bot</span></button>
        <span className="grow2" />
        <button className="nicon" title="Save the chart as a picture" aria-label="Snapshot" onClick={() => chart.current?.snapshot()}><Camera size={17} /></button>
        <button className="nicon" title="Full screen (F)" aria-label="Full screen" onClick={toggleFull}><Maximize size={17} /></button>
        <button className="nicon" title={`Colour theme: ${look.name}`} aria-label="Colour theme" onClick={e => { e.currentTarget.blur(); setPicking({ pref }); }}><Palette size={17} /></button>
        <button className={'nicon' + (st.panel ? ' act' : '')} title="Settings (P)" aria-label="Settings" aria-expanded={st.panel} onClick={() => setSettings({ panel: !st.panel })}><Settings size={17} /></button>
      </header>
      <main id="body">
        <section id="left">
          <div id="chartRow">
            <DrawToolbar glyph={JcIcon} draw={replay?.draw ?? draw} sym={feed.fs.sym} onSnapshot={() => chart.current?.snapshot()} />
            <div className="chartcol">
              {bot && !replay && <BotPanel feed={feed} onClose={() => setBot(false)} />}
              {studies.length > 0 && <div className="studychips">{studies.map(k => {
                const s = studyOf(k); if (!s) return null;
                const p = paramsOf(s, studyParams[k]);
                return (
                  <span key={k} className="chip">
                    <button disabled={!p.length} title={p.length ? 'Change its numbers' : undefined} aria-expanded={editing === k} onClick={() => setEditing(v => (v === k ? null : k))}>{s.name} {p.join(', ')}</button>
                    {editing === k && <>
                      {p.map((v, i) => <input key={i} type="number" min={1} max={500} defaultValue={v} aria-label={`${s.name} number ${i + 1}`} onChange={e => { const n = Math.round(+e.target.value); if (n >= 1 && n <= 500) setStudyParams(all => ({ ...all, [k]: paramsOf(s, all[k]).map((x, j) => (j === i ? n : x)) })); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') setEditing(null); }} />)}
                      <button title="Back to the usual numbers" onClick={() => { setStudyParams(all => { const { [k]: _, ...rest } = all; return rest; }); setEditing(null); }}>↺</button>
                    </>}
                    <button title="Remove this indicator" aria-label={`Remove ${s.name}`} onClick={() => toggleStudy(k)}>✕</button>
                  </span>
                );
              })}</div>}
              {replay ? (
                <Replay {...replay} studies={studies} studyParams={studyParams} settings={shown} setSettings={setSettings} theme={theme} palette={look.palette} leverage={lev} setLev={setLev} margin={margin} setMargin={setMargin} chartRef={chart} onExit={() => setReplay(null)} />
              ) : (
                <Chart ref={chart} feed={feed} store={trade} draw={draw} positions={wallet.state?.positions ?? none} history={wallet.state?.history ?? none} compact studies={studies} studyParams={studyParams} compare={compare} onSettings={() => setSettings({ panel: true })}
                  settings={shown} setSettings={setSettings} theme={theme} palette={look.palette} resetKey={`${feed.fs.sym}|${feed.tf.k}`}
                  leverage={1} setLev={noop} margin="" setMargin={noop} onInstant={noop}>
                  <PropsBar draw={draw} />
                </Chart>
              )}
            </div>
          </div>
          {!replay && <JcTrade wallet={wallet} fs={feed.fs} price={price} live={feed.mode === 'live'} spot={!!feed.fs.deribit && feed.srcName.startsWith('Coinbase')} />}
          <div className="rangebar" role="toolbar" aria-label="Range and scale">
            <div className="seg">{RANGES.map(([k, tf, days]) => <button key={k} title={`${k} of ${tf} candles`} onClick={() => showRange(tf, days())}>{k}</button>)}</div>
            <button className="ghost" title="Back to the latest candles (R)" onClick={() => chart.current?.reset()}>Reset view</button>
            <span className="grow2" />
            {!replay && high24 != null && low24 != null && <span className="clock">24h high {fmt(high24, feed.fs.dec)} · low {fmt(low24, feed.fs.dec)}</span>}
            <span className={'chartsrc' + (feed.status.kind === 'warn' ? ' dn' : '')} role="status" title={feed.status.text}>{feed.mode === 'live' ? `● ${feed.srcName}` : feed.status.text}</span>
            <Clock />
            {([['pct', '%'], ['log', 'log'], ['autoScale', 'auto']] as const).map(([k, label]) => <button key={k} className={'ghost' + (st[k] ? ' act' : '')} aria-pressed={st[k]} onClick={() => setSettings({ [k]: !st[k] })}>{label}</button>)}
          </div>
        </section>
        <ControlsPanel chartOnly noModel={!!replay} settings={st} setSettings={setSettings} draw={replay?.draw ?? draw} sym={feed.fs.sym} dec={feed.fs.dec} feed={replay?.feed ?? feed} onSnapshot={() => chart.current?.snapshot()} onCsv={() => chart.current?.exportCsv()} />
      </main>
      {(dialog === 'symbol' || dialog === 'compare') && <SymbolSearch title={dialog === 'symbol' ? 'Search markets' : 'Compare with'} list={dialog === 'symbol' ? markets : markets.filter(f => f.sym !== feed.fs.sym)}
        current={dialog === 'symbol' ? feed.fs.sym : compare?.fs.sym ?? ''} favs={favs} onFav={k => setFavs(v => (v.includes(k) ? v.filter(x => x !== k) : [...v, k]))} onPick={dialog === 'symbol' ? pickSymbol : pickCompare} onClose={() => setDialog(null)} />}
      {dialog === 'alerts' && <AlertList draw={draw} current={feed.fs} price={feed.mode === 'live' ? price : null} onOpen={s => { if (markets.some(f => f.sym === s)) pickSymbol(s); }} onClose={() => setDialog(null)} />}
      {dialog === 'indicators' && <IndicatorSearch show={st.show} studies={studies} onPreset={k => { const x = PRESETS.find(v => v.k === k); if (x) { setSettings({ show: { ...x.show } }); setStudies([]); } }} onShow={k => setSettings({ show: { ...st.show, [k]: !st.show[k] } })} onStudy={toggleStudy} onClose={() => setDialog(null)} />}
      {picking && <ThemePicker current={look.k} onPreview={showTheme}
        onPick={k => { showTheme(k); setSavedTheme(k); setPreview(''); setPicking(null); }}
        onCancel={() => { if (preview) setThemePref(picking.pref); setPreview(''); setPicking(null); }} />}
      <div id="toast" className={toast ? 'show ' + toast.kind : ''}>{toast?.msg}</div>
    </div>
  );
}
