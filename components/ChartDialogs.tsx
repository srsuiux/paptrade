'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { FUT_SYMS, type FutSym } from '@/lib/config';
import type { DrawStore } from '@/lib/drawStore';
import { fmt } from '@/lib/format';
import { useDraw } from '@/lib/hooks';
import { fetchQuotes, quoteKey, type Quote } from '@/lib/quotes';
import { PRESETS, type ChartSettings } from '@/lib/settings';
import { STUDIES, studyLabel } from '@/lib/studies';

type Item = { k: string; label: string; note: string; on?: boolean; fav?: boolean; price?: ReactNode };

const useEscape = (onClose: () => void) => useEffect(() => {
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}, [onClose]);

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEscape(onClose);
  return (
    <div className="pickwrap" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pick" role="dialog" aria-modal="true" aria-label={title}>
        <div className="pickhead"><b>{title}</b><button className="ghost" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}

/** A search box over a list. Enter picks the first match; Escape or a click outside closes it. */
function Picker({ title, items, onPick, onClose, onFav, foot }: { title: string; items: Item[]; onPick: (k: string) => void; onClose: () => void; onFav?: (k: string) => void; foot?: ReactNode }) {
  const [q, setQ] = useState('');
  const find = q.trim().toLowerCase();
  // a ticker or name that starts with what was typed comes before a match in the middle
  const rank = (i: Item) => (i.label.toLowerCase().startsWith(find) ? 0 : i.note.toLowerCase().startsWith(find) ? 1 : 2);
  const found = items.filter(i => `${i.label} ${i.note}`.toLowerCase().includes(find))
    .sort((a, b) => rank(a) - rank(b) || Number(!!b.fav) - Number(!!a.fav));
  return (
    <Dialog title={title} onClose={onClose}>
      <input autoFocus value={q} placeholder="Search" aria-label="Search" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && found[0]) onPick(found[0].k); }} />
      <div className="picklist">
        {found.map(i => <div key={i.k} className="pickrow">
          {onFav && <button className={'star' + (i.fav ? ' on' : '')} title={i.fav ? 'Remove from favourites' : 'Add to favourites'} aria-pressed={i.fav} onClick={() => onFav(i.k)}>{i.fav ? '★' : '☆'}</button>}
          <button className="pickit" aria-pressed={i.on} onClick={() => onPick(i.k)}><b>{i.label}</b><span>{i.note}</span>{i.price}<i>{i.on ? '✓' : ''}</i></button>
        </div>)}
        {!found.length && <p>Nothing matches “{q}”.</p>}
      </div>
      {foot}
    </Dialog>
  );
}

export function SymbolSearch({ title, list, current, favs, onFav, onPick, onClose }: { title: string; list: FutSym[]; current: string; favs: string[]; onFav: (sym: string) => void; onPick: (sym: string) => void; onClose: () => void }) {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  useEffect(() => { let gone = false; fetchQuotes().then(q => { if (!gone) setQuotes(q); }).catch(() => {}); return () => { gone = true; }; }, []);
  const price = (f: FutSym) => {
    const q = quotes[quoteKey(f)]; if (!q) return <em />;
    const c = q.prev ? (q.price / q.prev - 1) * 100 : 0;
    return <em>{fmt(q.price, f.dec)} <span className={c >= 0 ? 'up' : 'dn'}>{c >= 0 ? '+' : ''}{c.toFixed(2)}%</span></em>;
  };
  return <Picker title={title} onClose={onClose} onPick={onPick} onFav={onFav}
    items={list.map(f => ({ k: f.sym, label: f.sym, note: `${f.name} · ${f.cat}`, on: f.sym === current, fav: favs.includes(f.sym), price: price(f) }))} />;
}

/** Every price alert, on every market. */
export function AlertList({ draw, current, price, onOpen, onClose }: { draw: DrawStore; current: FutSym; price: number | null; onOpen: (sym: string) => void; onClose: () => void }) {
  useDraw(draw);
  const [at, setAt] = useState('');
  const dec = (sym: string) => FUT_SYMS.find(f => f.sym === sym)?.dec ?? 2;
  const value = Number(at), ok = value > 0 && price != null;
  const add = () => { if (!ok) return; draw.addAlert(current.sym, Number(value.toFixed(current.dec)), price); setAt(''); };
  return (
    <Dialog title="Price alerts" onClose={onClose}>
      <form className="alertadd" onSubmit={e => { e.preventDefault(); add(); }}>
        <span>{current.sym} crosses</span>
        <input autoFocus type="number" step="any" min="0" value={at} placeholder={price == null ? 'Waiting for a price' : fmt(price, current.dec)} aria-label="Alert price" onChange={e => setAt(e.target.value)} />
        <button className="ghost act" disabled={!ok}>Add</button>
      </form>
      <div className="picklist">
        {draw.alerts.map(a => <div key={a.id} className="pickrow">
          <button className="pickit" title={`Open ${a.sym}`} onClick={() => onOpen(a.sym)}><b>{a.sym}</b><span>{a.dir === 'up' ? 'rises to' : 'falls to'} {fmt(a.price, dec(a.sym))}</span></button>
          <button className="star" title="Delete this alert" aria-label="Delete alert" onClick={() => draw.removeAlert(a.id)}>✕</button>
        </div>)}
        {!draw.alerts.length && <p>No alerts yet.</p>}
      </div>
      <div className="pickfoot">Alerts are checked only while this page is open, against live prices.</div>
    </Dialog>
  );
}

// the indicators the chart had already, by their settings key
const BUILT_IN: [keyof ChartSettings['show'], string][] = [
  ['ema', 'Two EMAs'], ['ma', 'Long moving average'], ['vwap', 'VWAP'], ['bb', 'Bollinger bands'], ['st', 'Supertrend'], ['cross', 'EMA cross marks'],
  ['vol', 'Volume'], ['vp', 'Volume profile'], ['sr', 'Auto support / resistance'], ['pdl', 'Prior day high / low / close'],
  ['rsi', 'Relative strength index (RSI)'], ['macd', 'MACD'], ['stoch', 'Stochastic'],
];

export function IndicatorSearch({ show, studies, onShow, onStudy, onPreset, onClose }: {
  show: ChartSettings['show']; studies: string[]; onShow: (k: keyof ChartSettings['show']) => void; onStudy: (k: string) => void; onPreset: (k: string) => void; onClose: () => void;
}) {
  const items: Item[] = [
    ...BUILT_IN.map(([k, label]) => ({ k: 'show:' + k, label, note: '', on: show[k] })),
    ...STUDIES.map(s => ({ k: s.k, label: studyLabel(s, s.params), note: '', on: studies.includes(s.k) })),
  ].sort((a, b) => a.label.localeCompare(b.label));
  return <Picker title="Indicators" items={items} onClose={onClose} onPick={k => (k.startsWith('show:') ? onShow(k.slice(5) as keyof ChartSettings['show']) : onStudy(k))}
    foot={<div className="pickfoot"><div className="presets"><span>Presets</span>{PRESETS.map(x => <button key={x.k} className="chip" onClick={() => onPreset(x.k)}>{x.label}</button>)}</div>Change an added indicator’s numbers on its tag above the chart; built-in ones are in Settings. An indicator is not advice.</div>} />;
}
