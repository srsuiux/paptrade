'use client';
import { useEffect, useRef, useState } from 'react';
import { futOf } from '@/lib/config';
import type { DrawStore } from '@/lib/drawStore';
import { fmt } from '@/lib/format';
import { loadSound, playSound, saveSound, SOUNDS, type SoundKind, type SoundPrefs } from '@/lib/alertSound';
import type { MarketFeed } from '@/lib/market';
import type { AccountStore } from '@/lib/store';
import Icon from './Icon';
import { usePopPos } from './usePopPos';

/** Toolbar icon: add price alerts for the open market, see every alert, and choose the alert sound. */
export default function AlertsMenu({ feed, draw, store }: { feed: MarketFeed; draw: DrawStore; store: AccountStore }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  const [snd, setSnd] = useState<SoundPrefs>({ on: true, kind: 'chime', vol: 0.6 });
  const box = useRef<HTMLDivElement>(null);
  const pos = usePopPos(box, open);
  useEffect(() => { setSnd(loadSound()); }, []);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const fs = feed.fs, cur = feed.mkt.price, dec = fs.dec;
  const upd = (p: Partial<SoundPrefs>) => { const n = { ...snd, ...p }; setSnd(n); saveSound(n); };
  const add = (price: number) => {
    if (!isFinite(price) || price <= 0) return store.toast('Enter a price above 0', 'bad');
    if (cur == null) return store.toast('Waiting for a live price', 'bad');
    const px = Number(price.toFixed(dec));
    draw.addAlert(fs.sym, px, cur);
    store.note('alert', `Alert set · ${fs.sym} at ${fmt(px, dec)}`, `Fires when price crosses ${fmt(px, dec)} (now ${fmt(cur, dec)})`, fs.sym);
    store.toast(`Alert set at ${fmt(px, dec)}`, 'good'); setVal('');
  };
  const all = [...draw.alerts].sort((a, b) => a.sym.localeCompare(b.sym) || a.price - b.price);
  const quick: [string, number][] = [['−1%', -0.01], ['−0.5%', -0.005], ['+0.5%', 0.005], ['+1%', 0.01]];

  return (
    <div className="setwrap" ref={box}>
      <button className={'ibtn' + (open ? ' act' : '')} aria-haspopup="dialog" aria-expanded={open} aria-label="Price alerts" onClick={() => setOpen(v => !v)} title="Price alerts">
        <Icon n="alert" size={17} />{all.length > 0 && <b className="abadge">{all.length}</b>}
      </button>
      {open && <div className="setpop alertpop" role="dialog" aria-label="Price alerts" style={pos}>
        <div className="ahead"><b>Price alerts</b><small>{fs.sym} now {cur != null ? fmt(cur, dec) : '—'}</small></div>
        <form className="aadd" onSubmit={e => { e.preventDefault(); add(parseFloat(val)); }}>
          <input value={val} onChange={e => setVal(e.target.value)} inputMode="decimal" placeholder={cur != null ? `Price, e.g. ${fmt(cur * 1.005, dec)}` : 'Price'} aria-label={`Alert price for ${fs.sym}`} />
          <button className="mini accent" type="submit">Add alert</button>
        </form>
        <div className="aquick">{quick.map(([l, f]) => <button key={l} className="mini" disabled={cur == null} onClick={() => cur != null && add(cur * (1 + f))}>{l}</button>)}</div>

        <div className="alist">
          {all.length ? all.map(a => {
            const f = futOf(a.sym), mine = a.sym === fs.sym;
            return <div key={a.id} className="arow"><span><b>{a.sym}</b> {a.dir === 'up' ? '≥' : '≤'} {fmt(a.price, f.dec)}</span>
              <small>{mine && cur != null ? ((a.price / cur - 1) * 100 >= 0 ? '+' : '') + ((a.price / cur - 1) * 100).toFixed(2) + '%' : ''}</small>
              <button className="ib del" aria-label="Delete alert" onClick={() => draw.removeAlert(a.id)}>✕</button></div>;
          }) : <div className="note">No alerts yet. Add a price above, or use the bell tool on the chart.</div>}
        </div>

        <div className="asound">
          <label className="atog"><input type="checkbox" checked={snd.on} onChange={e => upd({ on: e.target.checked })} /> Play a sound</label>
          <div className="arow2">
            <select value={snd.kind} onChange={e => { const k = e.target.value as SoundKind; upd({ kind: k }); playSound(k, snd.vol); }} disabled={!snd.on} aria-label="Alert sound">
              {SOUNDS.map(s => <option key={s.k} value={s.k}>{s.label}</option>)}
            </select>
            <input type="range" min={0.1} max={1} step={0.05} value={snd.vol} onChange={e => upd({ vol: +e.target.value })} disabled={!snd.on} aria-label="Volume" />
            <button className="mini" disabled={!snd.on} onClick={() => playSound(snd.kind, snd.vol)}>Test</button>
          </div>
          <small className="amuted">Alerts fire while this page is open. Alerts on other markets are checked as their prices arrive.</small>
        </div>
      </div>}
    </div>
  );
}
