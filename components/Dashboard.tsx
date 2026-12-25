'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CATEGORIES, FUT_SYMS, START, futOf, type Category, type FutSym } from '@/lib/config';
import { onCustomChange } from '@/lib/customCoins';
import { DrawStore } from '@/lib/drawStore';
import { upnl } from '@/lib/engine';
import { fmt, sgn, usd } from '@/lib/format';
import { useAccount, useDraw } from '@/lib/hooks';
import { signOutLocal } from '@/lib/localdb';
import { PriceWatch } from '@/lib/market';
import { assetUrl } from '@/lib/popout';
import { fetchQuotes, quoteKey, type Quote } from '@/lib/quotes';
import { endSession } from '@/lib/session';
import { AccountStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { playAlert, unlockAudio } from '@/lib/alertSound';
import { watch } from '@/lib/watch';
import AddCoinModal from './AddCoinModal';
import BalanceMenu from './BalanceMenu';
import { AddFundsModal } from './Modals';
import Logo from './Logo';

const signed = (v: number, d: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
const tone = (v: number | null) => (v == null ? '' : v >= 0 ? 'up' : 'dn');
const arrow = (v: number) => (v >= 0 ? '▲' : '▼');   // direction never rests on colour alone
/** A market with its latest numbers (null until a price has arrived). */
interface Row { f: FutSym; price: number | null; abs: number | null; pct: number | null }

function Tile({ label, value, sub, cls = '' }: { label: string; value: string; sub: string; cls?: string }) {
  return <div className="tile"><span>{label}</span><b className={cls}>{value}</b><small>{sub}</small></div>;
}

/** The biggest moves one way, as bars on a shared scale. */
function Movers({ title, rows, max }: { title: string; rows: Row[]; max: number }) {
  return (
    <section className="panel movers" aria-label={title}>
      <h2>{title}</h2>
      {rows.length ? rows.map(({ f, pct }) => (
        <Link key={f.sym} href={assetUrl(f.sym)} className="mover" title={`${f.name} ${signed(pct!, 2)}% since the previous close`}>
          <b>{f.sym}</b>
          <span className="track"><i className={tone(pct)} style={{ width: `${Math.max(2, (Math.abs(pct!) / max) * 100)}%` }} /></span>
          <em>{signed(pct!, 2)}%</em>
        </Link>
      )) : <p className="dashnote">None right now.</p>}
    </section>
  );
}

/** Every market's price on one screen. Each row opens that asset's chart at its own address. */
export default function Dashboard({ user }: { user: string }) {
  const router = useRouter();
  const [svc] = useState(() => ({ store: new AccountStore(), draw: new DrawStore(), others: new PriceWatch() }));
  const { store, draw, others } = svc;
  const acct = useAccount(store);
  useDraw(draw); useTheme();
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [failed, setFailed] = useState(false);
  const [ver, setVer] = useState(0);   // bumps when coins are added or removed
  const [find, setFind] = useState('');
  const [cat, setCat] = useState<Category | 'All'>('All');
  const [adding, setAdding] = useState<'Crypto' | 'Stocks' | null>(null);
  const [funding, setFunding] = useState(false);   // the add-practice-money window
  const [toast, setToast] = useState<{ msg: string; kind: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    document.title = 'Markets · paptrade';
    const show = (msg: string, kind?: string) => { setToast({ msg, kind: kind ?? '' }); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 3200); };
    store.toast = show;
    draw.onAlert = (a, price) => {
      const dec = futOf(a.sym).dec;
      show(`🔔 ${a.sym} crossed ${fmt(a.price, dec)}`, 'good'); playAlert();
      store.note('alert', `Alert hit · ${a.sym} crossed ${fmt(a.price, dec)}`, `Price now ${fmt(price, dec)}`, a.sym);
    };
    unlockAudio();
    store.load('live'); draw.load();
    const offStore = store.listenOtherWindows(), offDraw = draw.listenOtherWindows();
    setVer(v => v + 1);
    const offCustom = onCustomChange(() => setVer(v => v + 1));
    return () => { offStore(); offDraw(); offCustom(); };
  }, [store, draw]);
  useEffect(() => watch.resume(), []);   // a running indicator watch carries on here too

  // every open trade is watched from here too, so its stop, target and liquidation still fire
  const held = [...new Set(acct.positions.map(p => p.sym))].sort().join(',');
  const [, tick] = useState(0);
  useEffect(() => {
    others.onPrice = (s, p) => store.onPrice(s, p);
    others.onLost = s => { delete store.last[s]; };
    others.sync(ver && held ? held.split(',') : []);   // after added coins are restored
    if (!held) return;
    const t = setInterval(() => tick(n => n + 1), 1000);   // show the moving P&L
    return () => clearInterval(t);
  }, [ver, held, others, store]);
  useEffect(() => () => others.stop(), [others]);

  useEffect(() => {
    if (!ver) return;
    let alive = true;
    const load = async () => {
      try {
        const d = await fetchQuotes(); if (!alive) return;
        setQuotes(d); setFailed(!Object.keys(d).length);
        for (const f of FUT_SYMS) { const q = d[quoteKey(f)]; if (q) draw.checkAlerts(f.sym, q.price); }
      } catch { if (alive) setFailed(true); }   // keep the last numbers
    };
    load(); const t = setInterval(load, 10000);
    return () => { alive = false; clearInterval(t); };
  }, [ver, draw]);

  const all: Row[] = FUT_SYMS.map(f => {
    const d = quotes[quoteKey(f)], abs = d?.prev ? d.price - d.prev : null;
    return { f, price: d?.price ?? null, abs, pct: d?.prev ? (abs! / d.prev) * 100 : null };
  });
  const moved = all.filter(r => r.pct != null).sort((a, b) => b.pct! - a.pct!);
  const gainers = moved.filter(r => r.pct! > 0).slice(0, 5), losers = moved.filter(r => r.pct! < 0).slice(-5).reverse();
  const max = Math.max(0.01, ...[...gainers, ...losers].map(r => Math.abs(r.pct!)));
  const ups = moved.filter(r => r.pct! >= 0).length, downs = moved.length - ups;

  const openRows = acct.positions.map(p => {
    const f = futOf(p.sym), now = store.last[p.sym] ?? quotes[quoteKey(f)]?.price ?? null;
    return { p, f, now, pnl: now == null ? null : upnl(p, now) };
  });
  const openPnl = openRows.every(r => r.pnl != null) ? openRows.reduce((s, r) => s + r.pnl!, 0) : null;
  const gained = acct.wallet - START - (acct.deposits ?? 0);

  const q = find.trim().toLowerCase();
  const match = all.filter(({ f }) => (cat === 'All' || f.cat === cat) && (!q || f.sym.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)));

  return (
    <div className="dash">
      <header className="dashtop">
        <span className="brandmark"><Logo size={24} /><b>paptrade</b></span>
        <span className="grow2" />
        <div className="headbal"><BalanceMenu store={store} acct={acct} onAdd={() => setFunding(true)} /></div>
        <Link href="/trade-practice-gamified" className="questlink">🏆 Trade Quest</Link>
        <button className="ghost" onClick={async () => { await signOutLocal(); endSession(); router.replace('/'); }} title={`Practising as ${user}`}>Sign out</button>
      </header>

      <main className="dashmain">
        <div className="dashhead">
          <h1>Dashboard</h1>
          <span className={'dashlive' + (failed ? ' off' : '')}>{failed ? 'Prices unreachable, retrying' : 'Updates every 10s'}</span>
        </div>

        <div className="tiles">
          <Tile label="Practice balance" value={usd(acct.wallet)} sub={`${sgn(gained)} from trading`} />
          <Tile label="Open P&L" value={!openRows.length ? usd(0) : openPnl == null ? '—' : sgn(openPnl)} cls={openRows.length ? tone(openPnl) : ''}
            sub={openRows.length ? `${openRows.length} open trade${openRows.length > 1 ? 's' : ''}` : 'No open trade'} />
          <Tile label="Win rate" value={acct.trades ? `${Math.round((acct.wins / acct.trades) * 100)}%` : '—'} sub={acct.trades ? `${acct.wins} of ${acct.trades} closed trades` : 'No closed trades yet'} />
          <div className="tile">
            <span>Markets today</span>
            <b>{moved.length ? <><em className="up">▲ {ups}</em> <em className="dn">▼ {downs}</em></> : '—'}</b>
            <div className="breadth" role="img" aria-label={`${ups} markets up, ${downs} down`}><i className="up" style={{ flexGrow: ups }} /><i className="dn" style={{ flexGrow: downs }} /></div>
          </div>
        </div>

        {openRows.length > 0 && <section className="panel dashopen" aria-label="Open trades">
          <h2>Open trades</h2>
          {openRows.map(({ p, f, now, pnl }) => (
            <Link key={p.id} href={assetUrl(p.sym)}>
              <b>{p.sym} <span className={p.side === 'long' ? 'up' : 'dn'}>{p.side.toUpperCase()} {p.lev}x</span></b>
              <span><small>Entry</small> {fmt(p.entry, f.dec)}</span>
              <span><small>Now</small> {fmt(now, f.dec)}</span>
              <span><small>Stop</small> {fmt(p.sl, f.dec)}</span>
              <span><small>Target</small> {fmt(p.tp, f.dec)}</span>
              <b className={tone(pnl)}>{pnl == null ? '—' : sgn(pnl)}</b>
            </Link>
          ))}
        </section>}

        <div className="movergrid">
          <Movers title="Top gainers" rows={gainers} max={max} />
          <Movers title="Top losers" rows={losers} max={max} />
        </div>

        <div className="dashfilter">
          <div className="dchips" role="group" aria-label="Market group">
            {(['All', ...CATEGORIES] as const).map(c => <button key={c} className={cat === c ? 'on' : ''} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
          </div>
          <input value={find} onChange={e => setFind(e.target.value)} placeholder="Search markets" aria-label="Search markets" />
          <button className="mini" onClick={() => setAdding('Crypto')}>+ Coin</button>
          <button className="mini" onClick={() => setAdding('Stocks')}>+ Stock</button>
        </div>

        {CATEGORIES.map(c => {
          const rows = match.filter(r => r.f.cat === c);
          if (!rows.length) return null;
          return (
            <section key={c} aria-label={c}>
              <h2 className="grouphead">{c}</h2>
              <div className="cards">
                {rows.map(({ f, price, abs, pct }) => (
                  <Link key={f.sym} href={assetUrl(f.sym)} className="mcard">
                    <span className="mhead"><i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i><span><b>{f.sym}</b><small>{f.name}</small></span></span>
                    <span className="mprice">{fmt(price, f.dec)}</span>
                    <span className={'mchg ' + tone(pct)}>{pct == null ? '—' : <><em>{arrow(pct)} {signed(pct, 2)}%</em><small>{signed(abs!, f.dec > 4 ? f.dec : Math.min(f.dec, 4))}</small></>}</span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
        {!match.length && <p className="dashnote">No market matches. Use + Coin or + Stock to add one.</p>}
        <p className="dashnote">Prices from Yahoo Finance and Coinbase. Some markets are delayed by up to 15 minutes. Change is since the previous close.</p>
      </main>

      {adding && <AddCoinModal kind={adding} quotes={quotes} active="" onClose={() => setAdding(null)} onPick={sym => router.push(assetUrl(sym))} />}
      {funding && <AddFundsModal store={store} onClose={() => setFunding(false)} />}
      <div id="toast" className={toast ? 'show ' + toast.kind : ''}>{toast?.msg}</div>
    </div>
  );
}
