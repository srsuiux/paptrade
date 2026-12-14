'use client';
import { useEffect, useRef, useState } from 'react';
import type { AccountStore } from '@/lib/store';
import type { MarketFeed } from '@/lib/market';
import { setThemePref, type ThemePref } from '@/lib/theme';
import type { Account } from '@/lib/types';
import type { DrawStore } from '@/lib/drawStore';
import AlertsMenu from './AlertsMenu';
import { TOUR_EVENT } from './Tour';

export interface ViewState { list: boolean; info: boolean; trade: boolean; positions: boolean; tools: boolean }
export const DEFAULT_VIEW: ViewState = { list: true, info: true, trade: true, positions: true, tools: true };
const VIEW_ITEMS: [keyof ViewState, string][] = [['list', 'Markets list'], ['info', 'Price details'], ['trade', 'Trade and news'], ['positions', 'Positions strip'], ['tools', 'Drawing tools']];

type Props = {
  store: AccountStore; draw: DrawStore; feed: MarketFeed; acct: Account; themePref: ThemePref;
  onAdd: () => void; notesOpen: boolean; onNotes: () => void;
  view: ViewState; onView: (k: keyof ViewState) => void; onResetView: () => void;
  layout: 'single' | 'grid'; onLayout: (l: 'single' | 'grid') => void;
  full: boolean; onFull: () => void;
  user: string; onSignOut: () => void;
};

/** The one navigation bar: a floating dock at the bottom of the page. Everything generic lives in Settings. */
export default function TopBar({ feed, acct, store, draw, themePref, onAdd, notesOpen, onNotes, view, onView, onResetView, layout, onLayout, full, onFull, user, onSignOut }: Props) {
  const fs = feed.fs;
  const [setOpen, setSetOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!setOpen) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setSetOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSetOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [setOpen]);

  return (
    <nav id="dock" aria-label="Main">
      <AlertsMenu feed={feed} draw={draw} store={store} />
      <button className={'dbtn' + (notesOpen ? ' act' : '')} onClick={onNotes} title="Notes">📝 <span>Notes</span></button>
      <div className="setwrap" ref={box}>
        <button className={'dbtn' + (setOpen ? ' act' : '')} aria-haspopup="dialog" aria-expanded={setOpen} onClick={() => setSetOpen(v => !v)} title="Settings">⚙ <span>Settings</span></button>
        {setOpen && <div className="setpop" role="dialog" aria-label="Settings">
          <div className="sgroup">View</div>
          <div className="srow"><label>Charts</label>
            <div className="seg"><button className={layout === 'single' ? 'on' : ''} onClick={() => onLayout('single')}>One</button><button className={layout === 'grid' ? 'on' : ''} onClick={() => onLayout('grid')}>2×2</button></div></div>
          {VIEW_ITEMS.map(([k, label]) => <label key={k} className="srow scheck"><span>{label}</span><input type="checkbox" checked={view[k]} onChange={() => onView(k)} /></label>)}
          <label className="srow scheck"><span>Notes</span><input type="checkbox" checked={notesOpen} onChange={onNotes} /></label>
          <button className="srow sbtn" onClick={onResetView}><span>Reset layout</span></button>
          <div className="sgroup">General</div>
          <div className="srow"><label htmlFor="themeSel">Appearance</label>
            <select id="themeSel" value={themePref} onChange={e => setThemePref(e.target.value as ThemePref)}>
              {([['light', '☀ Light'], ['black', '☾ Dark'], ['system', '◐ System']] as const).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select></div>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); onFull(); }}><span>{full ? 'Exit full screen' : 'Full screen'}</span><span className="kbd">F</span></button>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); window.dispatchEvent(new Event(TOUR_EVENT)); }}><span>Take the tour</span></button>
          <div className="sgroup">Account</div>
          <div className="srow"><span>Practising as</span><b>{user}</b></div>
          <button className="srow sbtn" onClick={onSignOut}><span>Sign out</span></button>
          <div className="note" style={{ padding: '2px 10px 6px', fontSize: 11, color: 'var(--muted)' }}>Your balance, trades and notes stay on this device.</div>
        </div>}
      </div>
    </nav>
  );
}
