'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FUT_SYMS } from '@/lib/config';
import { fmt } from '@/lib/format';
import { addCoin, coinbaseCatalog, parseSymbol, stockMatches, validateCoin, validateStock, type StockHit } from '@/lib/customCoins';

type Q = { price: number; prev: number };

/** Centered picker: your current crypto watchlist, plus every Coinbase USD coin, filtered as you type. */
export default function AddCoinModal({ kind = 'Crypto', quotes, active, onClose, onPick }: { kind?: 'Crypto' | 'Stocks'; quotes: Record<string, Q>; active: string; onClose: () => void; onPick: (sym: string) => void }) {
  const stock = kind === 'Stocks', noun = stock ? 'stock' : 'coin';
  const [q, setQ] = useState(''), [catalog, setCatalog] = useState<string[] | null>(stock ? [] : null), [hits, setHits] = useState<StockHit[]>([]), [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); if (!stock) coinbaseCatalog().then(setCatalog); }, [stock]);
  useEffect(() => {   // stocks: ask Yahoo as the user types
    if (!stock) return;
    const t = q.trim();
    if (!t) { setHits([]); setSearching(false); return; }
    setSearching(true);
    let live = true;
    const id = setTimeout(() => { stockMatches(t).then(r => { if (live) { setHits(r); setSearching(false); } }); }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [q, stock]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const term = q.trim().toUpperCase().replace(/-?USD$/, '');
  const mine = FUT_SYMS.filter(f => f.cat === kind);
  const mineHit = mine.filter(f => !term || f.sym.includes(term) || f.name.toUpperCase().includes(term));
  const have = new Set(mine.map(f => f.sym));
  const more = useMemo(() => {
    if (stock) return hits.filter(h => !have.has(h.symbol)).map(h => h.symbol);
    if (!catalog) return [];
    const hit = catalog.filter(s => !have.has(s) && (!term || s.includes(term)));
    return hit.sort((a, b) => (a.startsWith(term) ? 0 : 1) - (b.startsWith(term) ? 0 : 1) || a.length - b.length || a.localeCompare(b)).slice(0, 60);
  }, [catalog, hits, stock, term, mine.length]);   // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (raw: string) => {
    if (busy) return;
    setBusy(raw); setErr('');
    const r = await (stock ? validateStock(raw) : validateCoin(raw));
    setBusy('');
    if (!r.ok) { setErr(r.error); return; }
    addCoin(r.coin); onPick(r.coin.sym); onClose();
  };
  const submit = () => {
    const first = mineHit[0] ?? null, p = stock ? q.trim().toUpperCase() : parseSymbol(q);
    if (mineHit.length && mineHit[0].sym === p) { onPick(mineHit[0].sym); onClose(); }
    else if (p && (more[0] === p || !more.length || !first)) add(p);
    else if (more[0]) add(more[0]);
    else if (first) { onPick(first.sym); onClose(); }
  };

  return (
    <div className="lmodal" role="dialog" aria-modal="true" aria-labelledby="acTitle" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lcard acard">
        <div className="achead"><h2 id="acTitle">Add a {noun}</h2><button className="acx" onClick={onClose} aria-label="Close">×</button></div>
        <p className="lsub2">{stock ? 'Search US stocks and ETFs by ticker or company name. Prices come from Yahoo Finance and may be delayed.' : 'Search Coinbase USD markets. Only coins Coinbase is trading right now can be added.'}</p>
        <form onSubmit={e => { e.preventDefault(); submit(); }}>
          <input ref={input} className="oinput acin" value={q} onChange={e => { setQ(e.target.value); setErr(''); }} placeholder={stock ? 'Search, for example AMD or Nike' : 'Search, for example PEPE'} aria-label={`Search ${noun}s`} autoComplete="off" spellCheck={false} maxLength={stock ? 24 : 16} />
        </form>
        <p className="lerr" role="alert">{err}</p>
        <div className="aclist">
          {mineHit.length > 0 && <div className="achd">On your watchlist</div>}
          {mineHit.map(f => {
            const y = quotes[f.yahoo ?? f.coinbase], pct = y?.prev ? ((y.price - y.prev) / y.prev) * 100 : null;
            return (
              <button key={f.sym} className="acrow" onClick={() => { onPick(f.sym); onClose(); }}>
                <i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i>
                <span className="acname"><b>{f.sym}</b><small>{f.name}</small></span>
                <span className="acpx">{y ? fmt(y.price, f.dec) : ''}</span>
                <span className={'acch ' + (pct == null ? '' : pct >= 0 ? 'up' : 'dn')}>{pct != null ? (pct >= 0 ? '+' : '−') + Math.abs(pct).toFixed(2) + '%' : ''}</span>
                <span className="actag">{f.sym === active ? 'Open' : 'Added'}</span>
              </button>
            );
          })}
          {more.length > 0 && <div className="achd">{stock ? 'Search results' : term ? 'On Coinbase' : 'More on Coinbase'}</div>}
          {more.map(s => (
            <button key={s} className="acrow" onClick={() => add(s)} disabled={!!busy}>
              <i className="wlico acgrey">{s[0]}</i>
              <span className="acname"><b>{s}</b><small>{stock ? (hits.find(h => h.symbol === s)?.name ?? '') + (hits.find(h => h.symbol === s)?.exchange ? ' · ' + hits.find(h => h.symbol === s)?.exchange : '') : s + '-USD'}</small></span>
              <span className="acpx" />
              <span className="acch" />
              <span className="acadd">{busy === s ? 'Checking…' : '+ Add'}</span>
            </button>
          ))}
          {!stock && !catalog && <div className="acnone">Loading Coinbase markets…</div>}
          {!stock && catalog && !mineHit.length && !more.length && <div className="acnone">{catalog.length ? `Coinbase has no USD market matching “${q.trim()}”.` : 'Could not load Coinbase markets. Type a symbol and press Enter to check it directly.'}</div>}
          {stock && !term && !mineHit.length && <div className="acnone">Type a ticker or company name to search.</div>}
          {stock && term && searching && !more.length && <div className="acnone">Searching…</div>}
          {stock && term && !searching && !mineHit.length && !more.length && <div className="acnone">{`No stock or ETF found for “${q.trim()}”. Press Enter to check the exact ticker.`}</div>}
        </div>
      </div>
    </div>
  );
}
