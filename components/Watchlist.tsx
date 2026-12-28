'use client';
import { kvSet, kvRemove } from '@/lib/localdb';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { CATEGORIES, FUT_SYMS, tradable, type Category } from '@/lib/config';
import { fmt } from '@/lib/format';
import { PriceWatch, type MarketFeed } from '@/lib/market';
import type { Account } from '@/lib/types';
import type { AccountStore } from '@/lib/store';
import type { DrawStore } from '@/lib/drawStore';
import { usePersisted } from '@/lib/persist';
import { tickerCoins, watchTickers } from '@/lib/tickers';
import AddCoinModal from './AddCoinModal';
import { onCustomChange, removeCoin } from '@/lib/customCoins';
import { fetchQuotes, quoteKey as ysym, type Quote as Q } from '@/lib/quotes';


/** TradingView-style symbol list on the right of the chart, grouped by market. */
export default function Watchlist({ feed, acct, store, draw, onSymbol, children }: { children?: ReactNode; feed: MarketFeed; acct: Account; store: AccountStore; draw: DrawStore; onSymbol: (s: string) => void }) {
  const [quotes, setQuotes] = useState<Record<string, Q>>({});
  const [ver, setVer] = useState(0);   // bumps when coins are added or removed
  const [adding, setAdding] = useState<'Crypto' | 'Stocks' | null>(null);
  useEffect(() => { setVer(v => v + 1); return onCustomChange(() => setVer(v => v + 1)); }, []);   // saved coins are restored on the client, so draw them after mount
  // crypto streams as it trades; the chart's own market already has its feed
  const streamed = useRef<Record<string, number>>({});
  const [, redraw] = useState(0);
  useEffect(() => {
    const watcher = new PriceWatch();
    watcher.onPrice = (s, p) => { streamed.current[s] = p; };
    watcher.onLost = s => { delete streamed.current[s]; };
    watcher.sync(FUT_SYMS.filter(f => f.deribit).map(f => f.sym));
    const stop = watchTickers((s, p) => { streamed.current[s] = p; if (s !== feed.fs.sym) draw.checkAlerts(s, p); }, () => { for (const f of tickerCoins()) delete streamed.current[f.sym]; });
    const t = setInterval(() => redraw(n => n + 1), 500);
    return () => { clearInterval(t); watcher.stop(); stop(); };
  }, [ver]);
  const [shut, setShut] = usePersisted<Partial<Record<Category, boolean>>>('watch.shut', {});

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const d = await fetchQuotes(); if (!alive) return; setQuotes(d);
        // alerts on markets that are not open on the chart are checked from these prices
        for (const f of FUT_SYMS) { const y = d[ysym(f)]; if (y && (f.yahoo || f.deribit) && f.sym !== feed.fs.sym && draw.alerts.some(a => a.sym === f.sym)) draw.checkAlerts(f.sym, y.price); }
      } catch { /* keep the last numbers */ }
    };
    load(); const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [ver]);

  const groups = useMemo(() => {
    // only what can be traded; a trade already open on another market stays listed, so it can be reached and closed
    const listed = (f: (typeof FUT_SYMS)[number]) => tradable(f) || acct.positions.some(p => p.sym === f.sym);
    return CATEGORIES.map(cat => ({ cat, rows: FUT_SYMS.filter(f => f.cat === cat && listed(f)) })).filter(g => g.rows.length);
  }, [ver, acct.positions]);

  const sgn = (v: number, d: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
  const root = useRef<HTMLElement>(null);
  const KEY = 'papertrader.width--wl-w';
  const setW = (w: number | null) => {
    const el = document.documentElement.style;
    if (w == null) el.removeProperty('--wl-w'); else el.setProperty('--wl-w', Math.round(w) + 'px');
    try { if (w == null) kvRemove(KEY); else kvSet(KEY, String(Math.round(w))); } catch { /* ignore */ }
  };
  useEffect(() => { try { const w = Number(localStorage.getItem(KEY)); if (w > 0) document.documentElement.style.setProperty('--wl-w', w + 'px'); } catch { /* ignore */ } }, []);
  // CSS clamps the result: never wider than 35% of the page, never narrower than the content
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !root.current) return;
    e.preventDefault();
    const el = e.currentTarget, x0 = e.clientX, w0 = root.current.offsetWidth;
    el.setPointerCapture(e.pointerId); el.classList.add('drag');
    const move = (m: globalThis.PointerEvent) => setW(Math.min(window.innerWidth * 0.35, w0 + x0 - m.clientX));
    const up = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', move); el.removeEventListener('lostpointercapture', up); };
    el.addEventListener('pointermove', move); el.addEventListener('lostpointercapture', up);
  };
  const nudge = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' || !root.current) return;
    e.preventDefault(); e.nativeEvent.stopPropagation();
    setW(Math.min(window.innerWidth * 0.35, root.current.offsetWidth + (e.key === 'ArrowLeft' ? 20 : -20)));
  };

  return (
    <>
    <aside id="watchlist" ref={root} aria-label="Markets">
      <div className="wlgrip" role="separator" aria-orientation="vertical" aria-label="Drag to resize the watchlist" title="Drag to resize · double-click to reset" tabIndex={0}
        onPointerDown={drag} onDoubleClick={() => setW(null)} onKeyDown={nudge} />
      <div className="wlhead"><b>Watchlist</b></div>
      <div className="wlcols"><span>Symbol</span><span>Last</span><span>Chg</span><span>Chg%</span></div>
      <div className="wlscroll">
        {groups.map(({ cat, rows }) => {
          const closed = shut[cat];
          return (
            <section key={cat}>
              <div className="wlcathead">
                <button className="wlcat" aria-expanded={!closed} onClick={() => setShut(s => ({ ...s, [cat]: !s[cat] }))}><i>{closed ? '›' : '⌄'}</i>{cat}</button>
                {(cat === 'Crypto' || cat === 'Stocks') && <button className="wladd" title={cat === 'Crypto' ? 'Add a Coinbase coin' : 'Add a stock'} aria-label={cat === 'Crypto' ? 'Add a coin' : 'Add a stock'} onClick={() => setAdding(cat)}>+</button>}
              </div>
              {!closed && rows.map(f => {
                const live = f.sym === feed.fs.sym, y = quotes[ysym(f)];
                const price = live && feed.mkt.price != null ? feed.mkt.price : streamed.current[f.sym] ?? y?.price ?? null;
                const pct = live && feed.mkt.chg24 != null ? feed.mkt.chg24 : y && y.prev && price != null ? ((price - y.prev) / y.prev) * 100 : null;
                const abs = price != null && pct != null ? price - price / (1 + pct / 100) : null;
                const open = acct.positions.some(x => x.sym === f.sym), tone = pct == null ? '' : pct >= 0 ? 'up' : 'dn';
                return (
                  <button key={f.sym} className={'wlrow' + (live ? ' on' : '')} onClick={() => onSymbol(f.sym)} title={f.name}>
                    <span className="wlsym"><i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i><b>{f.sym}</b>{open && <i className="odot" />}{f.custom && !live && !open && <span className="wlx" role="button" tabIndex={0} title={`Remove ${f.sym}`} aria-label={`Remove ${f.sym}`} onClick={e => { e.stopPropagation(); removeCoin(f.sym); }} onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); removeCoin(f.sym); } }}>×</span>}</span>
                    <span className="wlpx">{price != null ? fmt(price, f.dec) : '—'}</span>
                    <span className={'wlch ' + tone}>{abs != null ? sgn(abs, Math.min(f.dec, 4)) : ''}</span>
                    <span className={'wlch ' + tone}>{pct != null ? sgn(pct, 2) + '%' : ''}</span>
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>
      <div className="wlbottom">
        <SymbolInfo feed={feed} prevClose={quotes[ysym(feed.fs)]?.prev ?? null} />
        {children}
      </div>
    </aside>
    {adding && <AddCoinModal kind={adding} quotes={quotes} active={feed.fs.sym} onClose={() => setAdding(null)} onPick={sym => { setShut(x => ({ ...x, [adding]: false })); onSymbol(sym); }} />}
    </>
  );
}

/** Price details for the selected market, pinned under the list like TradingView's symbol panel. */
function SymbolInfo({ feed, prevClose }: { feed: MarketFeed; prevClose: number | null }) {
  const f = feed.fs, m = feed.mkt, d = feed.daily, today = d[d.length - 1];
  const price = m.price, prev = prevClose ?? (d.length > 1 ? d[d.length - 2].c : null);
  const hi = m.high24 ?? today?.h ?? null, lo = m.low24 ?? today?.l ?? null;
  const pct = m.chg24 ?? (price != null && prev ? ((price - prev) / prev) * 100 : null);
  const abs = price != null && pct != null ? price - price / (1 + pct / 100) : null, tone = pct == null ? '' : pct >= 0 ? 'up' : 'dn';
  const pos = price != null && hi != null && lo != null && hi > lo ? Math.min(100, Math.max(0, ((price - lo) / (hi - lo)) * 100)) : null;
  const stats: [string, string][] = [
    ['Prev close', prev != null ? fmt(prev, f.dec) : '—'],
    ['Open', today ? fmt(today.o, f.dec) : '—'],
    ['Day high', hi != null ? fmt(hi, f.dec) : '—'],
    ['Day low', lo != null ? fmt(lo, f.dec) : '—'],
  ];
  if (m.funding != null) stats.push(['Funding / 8h', (m.funding * 100).toFixed(4) + '%']);
  return (
    <div className="wlinfo">
      <div className="wlih"><i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i><div><b>{f.sym}</b><small>{f.name} · {f.cat}</small></div><span className="wlsrc">{feed.mode === 'demo' ? 'Simulated' : feed.srcName}</span></div>
      <div className="wlip"><span className="wlbig">{price != null ? fmt(price, f.dec) : '—'}</span>
        <span className={'wlic ' + tone}>{abs != null && pct != null ? `${abs >= 0 ? '+' : '−'}${Math.abs(abs).toFixed(Math.min(f.dec, 4))}  ${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(2)}%` : ''}</span></div>
      {pos != null && <div className="wlrange" title="Where the price sits in today's range"><i style={{ left: pos + '%' }} /></div>}
      <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}
