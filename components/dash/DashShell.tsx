'use client';
import { Suspense, createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Activity, ArrowLeftRight, ChartCandlestick, GraduationCap, House, Newspaper, PanelLeftClose, PanelLeftOpen, Search, Settings, Star, Target, User } from 'lucide-react';
import { FUT_SYMS, futOf, type FutSym } from '@/lib/config';
import { watchTickers } from '@/lib/tickers';
import { onCustomChange } from '@/lib/customCoins';
import { DrawStore } from '@/lib/drawStore';
import { fmt } from '@/lib/format';
import { useAccount, useDraw } from '@/lib/hooks';
import { PriceWatch, minuteCandles } from '@/lib/market';
import { AVERAGE } from '@/lib/predict';
import { saveNav, type NavChoice } from '@/lib/navState';
import { simAverage } from '@/lib/simPrice';
import { assetUrl, marketHref } from '@/lib/popout';
import { fetchQuotes, quoteKey, type Quote } from '@/lib/quotes';
import { AccountStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { playAlert, unlockAudio } from '@/lib/alertSound';
import { watch } from '@/lib/watch';
import type { Account } from '@/lib/types';
import AddCoinModal from '../AddCoinModal';
import BalanceMenu from '../BalanceMenu';
import LocalDbGate from '../LocalDbGate';
import GuestNotice from './GuestNotice';
import RouteSkeleton, { Bone, ChartBones } from './Skeleton';
import Logo from '../Logo';
import { AddFundsModal } from '../Modals';

/** A market with its latest numbers (null until a price has arrived). */
export interface Row { f: FutSym; price: number | null; abs: number | null; pct: number | null; prev?: number; spark?: number[] }

/** What the frame shares with the page inside it. */
interface Dash {
  store: AccountStore; acct: Account;
  quotes: Record<string, Quote>; rows: Row[];
  loading: boolean;                               // no prices yet
  find: string;                                   // the header's search box
  addCoin: (kind: 'Crypto' | 'Stocks') => void;
  addFunds: () => void;
  watchMarket: (sym: string | null) => void;   // keep a live price for a market that has no trade yet
}
const DashContext = createContext<Dash | null>(null);
export function useDash() {
  const d = useContext(DashContext);
  if (!d) throw new Error('useDash needs DashShell around it');
  return d;
}

const PAGES = [
  { href: '/practice-trade', label: 'Home', icon: House },
  { href: assetUrl('BTC', '1m'), label: 'Chart', icon: ChartCandlestick },
  { href: '/trades', label: 'Trade', icon: ArrowLeftRight },
  { href: '/watchlist', label: 'Watchlist', icon: Star },
  { href: '/movers', label: 'Movers', icon: Activity },
  { href: '/news', label: 'News', icon: Newspaper },
  { href: '/predict', label: 'Predict', icon: Target },
  { href: '/learn', label: 'Learn', icon: GraduationCap },
];
const ACCOUNT = { href: '/account', label: 'Account', icon: User };
const SETTINGS = { href: '/settings', label: 'Settings', icon: Settings };   // sits at the foot of the sidebar

const titleOf = (path: string) => [...PAGES, SETTINGS].find(p => p.href === path)?.label ?? 'Home';

/** Wraps the dashboard's pages and the trading screen in the sidebar. A chart opened in its own tab gets
 *  the page alone. A visitor who has not signed in gets the same screens, as a guest. */
export default function DashShell({ user, nav, children }: { user: string | null; nav: NavChoice; children: ReactNode }) {
  const path = usePathname(), query = useSearchParams();
  // one choice for every screen. Until it is made, the chart starts folded, for room
  const [choice, setChoice] = useState(nav);
  useEffect(() => {
    // a sidebar folded before the choice moved into a cookie stays folded
    try { if (!nav && localStorage.getItem('papertrader.ui.dash.nav.mini') === 'true') { saveNav('mini'); setChoice('mini'); } } catch { /* ignore */ }
  }, [nav]);
  const chart = path.startsWith('/practice-trade/') || query.has('chart');
  const ownTab = query.has('tab') || query.has('tf') || query.has('chart');   // see readAddress in lib/popout
  // /account is where a database is made and opened, so nothing may be read or gated before it
  const side = { choice, onFold: (v: 'mini' | 'full') => { saveNav(v); setChoice(v); } };
  if (path === '/account') return <Frame {...side} user={user} chart={false} account>{children}</Frame>;
  if (ownTab && chart) return <LocalDbGate user={user} fallback={<div className="skalone"><ChartBones /></div>}>{children}</LocalDbGate>;
  // while the database opens: the real sidebar, and the shape of the page that is coming
  return (
    <LocalDbGate user={user} fallback={<Frame {...side} user={user} chart={chart} loading>{null}</Frame>}>
      <Frame {...side} user={user} chart={chart}>{children}</Frame>
    </LocalDbGate>
  );
}

/** The sidebar, and beside it either the trading screen or a dashboard page. The trading screen runs its
 *  own account and price watch, so the dashboard's must not run at the same time: two of them would each
 *  act on the same stop or target. */
function Frame({ choice, onFold, user, chart, account, loading, children }: { choice: NavChoice; onFold: (v: 'mini' | 'full') => void; user: string | null; chart: boolean; account?: boolean; loading?: boolean; children: ReactNode }) {
  const path = usePathname();
  useTheme();   // applies the chosen appearance on every page in the frame
  const folded = choice ? choice === 'mini' : chart, fold = () => onFold(folded ? 'full' : 'mini');
  const here = (label: string, href: string) => (chart ? label === 'Chart' : href === path);

  const item = ({ href, label, icon: I }: typeof SETTINGS) => (
    <Link key={href} href={href} title={label} className={here(label, href) ? 'on' : ''} aria-current={here(label, href) ? 'page' : undefined}><I /><span>{label}</span></Link>
  );

  return (
    <div className={'dash' + (folded ? ' navmini' : '') + (chart ? ' charting' : '')}>
      <nav className="dnav" aria-label="Main">
        <div className="navhead">
          <span className="brandmark"><Logo size={28} /><b>paptrade</b></span>
        </div>
        {PAGES.map(item)}
        <span className="grow2" />
        {item(ACCOUNT)}
        {item(SETTINGS)}
        <button className="navfold" onClick={fold} aria-expanded={!folded} aria-label={folded ? 'Expand sidebar' : 'Collapse sidebar'} title={folded ? 'Expand sidebar' : 'Collapse sidebar'}>{folded ? <PanelLeftOpen /> : <PanelLeftClose />}<span>Collapse</span></button>
      </nav>
      <div className="dcol">
        {!user && !account && !loading && <GuestNotice popup={!chart} />}
        {loading ? <>{!chart && <header className="dashtop"><h1>{titleOf(path)}</h1><span className="grow2" /><Bone w={90} h={20} /><Bone w={36} h={36} r={18} /></header>}<RouteSkeleton /></>
          : chart ? children : account ? <><header className="dashtop"><h1>Account</h1></header>{children}</> : <Pages user={user}>{children}</Pages>}
      </div>
    </div>
  );
}

// the last prices seen, shown at once when the dashboard is opened again; a reload starts empty
let seenQuotes: Record<string, Quote> = {};
let loadedBefore = false;   // saved data has been read once in this tab

/** The header and shared data of the dashboard's own pages. */
function Pages({ user, children }: { user: string | null; children: ReactNode }) {
  const router = useRouter(), path = usePathname();
  const [svc] = useState(() => {
    const made = { store: new AccountStore(), draw: new DrawStore(), others: new PriceWatch() };
    if (loadedBefore) { made.store.load('live'); made.draw.load(); }   // read at once, so the page is there on the first frame
    return made;
  });
  const { store, draw, others } = svc;
  const acct = useAccount(store);
  useDraw(draw);
  const [quotes, setQuotes] = useState<Record<string, Quote>>(() => seenQuotes);
  const [failed, setFailed] = useState(false);
  const [ver, setVer] = useState(() => (loadedBefore ? 1 : 0));   // bumps when coins are added or removed
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState<'Crypto' | 'Stocks' | null>(null);
  const [funding, setFunding] = useState(false);   // the add-practice-money window
  const [toast, setToast] = useState<{ msg: string; kind: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const view = useRef<HTMLDivElement>(null);
  const title = titleOf(path);

  useEffect(() => { view.current?.scrollTo(0, 0); }, [path]);
  useEffect(() => {
    const show = (msg: string, kind?: string) => { setToast({ msg, kind: kind ?? '' }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3200); };
    store.toast = show;
    draw.onAlert = (a, price) => {
      const dec = futOf(a.sym).dec;
      show(`🔔 ${a.sym} crossed ${fmt(a.price, dec)}`, 'good'); playAlert();
      store.note('alert', `Alert hit · ${a.sym} crossed ${fmt(a.price, dec)}`, `Price now ${fmt(price, dec)}`, a.sym);
    };
    unlockAudio();
    store.load('live'); draw.load(); loadedBefore = true;
    const offStore = store.listenOtherWindows(), offDraw = draw.listenOtherWindows();
    setVer(v => v + 1);
    const offCustom = onCustomChange(() => setVer(v => v + 1));
    return () => { offStore(); offDraw(); offCustom(); };
  }, [store, draw]);
  useEffect(() => watch.resume(), []);   // a running indicator watch carries on here too

  // every open trade is watched from here too, so its stop, target and liquidation still fire
  const [wanted, watchMarket] = useState<string | null>(null);
  const pending = (acct.predictions ?? []).filter(p => !p.result);
  // the big coins are watched all the time; the rest of the coins share one socket below. Either way, prices are live wherever shown
  const coins = useRef<Record<string, number>>({});
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!ver) return;
    const stop = watchTickers((s, p) => { coins.current[s] = p; draw.checkAlerts(s, p); }, () => { coins.current = {}; });
    const t = setInterval(() => redraw(n => n + 1), 500);
    return () => { stop(); clearInterval(t); };
  }, [ver, draw]);
  const streaming = FUT_SYMS.filter(f => f.deribit).map(f => f.sym);
  const held = [...new Set([...streaming, ...acct.positions.map(p => p.sym), ...pending.map(p => p.sym), ...(wanted ? [wanted] : [])])].sort().join(',');
  const [, tick] = useState(0);
  useEffect(() => {
    others.onPrice = (s, p) => { store.onPrice(s, p); if (futOf(s).deribit) draw.checkAlerts(s, p); };
    others.onLost = s => { delete store.last[s]; };
    const list = ver && held ? held.split(',') : [];   // after added coins are restored
    others.sync(list);
    for (const s of Object.keys(store.last)) if (!list.includes(s)) delete store.last[s];   // never trade on a price that has stopped updating
    if (!held) return;
    const t = setInterval(() => tick(n => n + 1), 500);   // redraw with the newest prices
    return () => clearInterval(t);
  }, [ver, held, others, store, draw]);
  useEffect(() => () => others.stop(), [others]);

  // predictions that have reached their end: the live price if we were watching, otherwise that minute's candle
  const looking = useRef(new Set<number>());
  const tape = useRef<Record<string, { t: number; p: number }[]>>({});   // a price a second, for the last minute's average
  useEffect(() => {
    if (!ver) return;
    const check = () => {
      const now = Date.now();
      const waiting = (store.getSnapshot().predictions ?? []).filter(p => !p.result);
      for (const s of new Set(waiting.map(p => p.sym))) {
        if (store.last[s] != null) tape.current[s] = [...(tape.current[s] ?? []).filter(x => x.t > now - 90_000), { t: now, p: store.last[s] }];
      }
      for (const p of waiting) {
        if (p.result || now < p.ends || looking.current.has(p.id)) continue;
        if (p.sim) { store.settle(p.id, simAverage(p.sym, p.sim, p.ends)); continue; }
        const late = now - p.ends;
        // watched through the last minute: settle on its average. Otherwise that minute's candle
        const seen = (tape.current[p.sym] ?? []).filter(x => x.t > p.ends - AVERAGE * 1000 && x.t <= p.ends);
        if (late < 4000 && seen.length >= AVERAGE * 0.75) { store.settle(p.id, seen.reduce((s, x) => s + x.p, 0) / seen.length); continue; }
        looking.current.add(p.id);
        minuteCandles(futOf(p.sym)).then(({ candles }) => {
          const covered = candles[candles.length - 1].t + 60_000 > p.ends;
          if (!covered && late < 30 * 60_000) return;   // a delayed feed has not got there yet
          const c = [...candles].reverse().find(k => k.t < p.ends);
          store.settle(p.id, c && p.ends - c.t < 5 * 60_000 ? (c.o + c.h + c.l + c.c) / 4 : null);
        }).catch(() => { /* offline: try again */ }).finally(() => setTimeout(() => looking.current.delete(p.id), 5000));
      }
    };
    const t = setInterval(check, 1000); check();
    return () => clearInterval(t);
  }, [ver, store]);

  useEffect(() => {
    if (!ver) return;
    let alive = true;
    const load = async () => {
      try {
        const d = await fetchQuotes(); if (!alive) return;
        seenQuotes = d; setQuotes(d); setFailed(!Object.keys(d).length);
        for (const f of FUT_SYMS) { const q = d[quoteKey(f)]; if (q && f.yahoo) draw.checkAlerts(f.sym, q.price); }
      } catch { if (alive) setFailed(true); }   // keep the last numbers
    };
    load(); const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [ver, draw]);

  const rows: Row[] = FUT_SYMS.map(f => {
    const d = quotes[quoteKey(f)], price = store.last[f.sym] ?? coins.current[f.sym] ?? d?.price ?? null, abs = d?.prev && price != null ? price - d.prev : null;
    return { f, price, abs, pct: abs != null ? (abs / d!.prev) * 100 : null, prev: d?.prev, spark: d?.spark };
  });
  const search = (v: string) => { setFind(v); if (v && path !== '/watchlist') router.push('/watchlist'); };

  return (
    <>
        <header className="dashtop">
          <h1>{title}</h1>
          <span className={'dashlive' + (failed ? ' off' : '')} title="Crypto streams as it trades. Stocks, futures, metals, energy and forex refresh every few seconds and can be delayed up to 15 minutes.">{failed ? 'Prices unreachable, retrying' : 'Live'}</span>
          <label className="dsearch"><Search aria-hidden="true" /><input type="search" value={find} onChange={e => search(e.target.value)} placeholder="Search markets" aria-label="Search markets" /></label>
          <div className="headbal">{ver ? <BalanceMenu store={store} acct={acct} onAdd={() => setFunding(true)} /> : <Bone w={90} h={20} />}</div>
          <Link href="/account" className="avatar" title={user ? `Practising as ${user}` : 'Guest: set up an account'}>{(user ?? 'Guest').slice(0, 1).toUpperCase()}</Link>
        </header>
        <div className="dview" ref={view}>
          <DashContext.Provider value={{ store, acct, quotes, rows, loading: !failed && !Object.keys(quotes).length, find, addCoin: setAdding, addFunds: () => setFunding(true), watchMarket }}>
            {ver ? <Suspense fallback={null}>{children}</Suspense> : <RouteSkeleton />}
          </DashContext.Provider>
        </div>

      {adding && <AddCoinModal kind={adding} quotes={quotes} active="" onClose={() => setAdding(null)} onPick={sym => router.push(marketHref(futOf(sym)))} />}
      {funding && <AddFundsModal drawer store={store} onClose={() => setFunding(false)} />}
      <div id="toast" className={toast ? 'show ' + toast.kind : ''}>{toast?.msg}</div>
    </>
  );
}
