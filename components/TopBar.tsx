'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { AccountStore } from '@/lib/store';
import type { MarketFeed } from '@/lib/market';
import type { Account } from '@/lib/types';
import type { DrawStore } from '@/lib/drawStore';
import AlertsMenu from './AlertsMenu';
import { TOUR_EVENT } from './Tour';
import Icon from './Icon';
import { usePopPos } from './usePopPos';

export interface ViewState { list: boolean; info: boolean; trade: boolean; positions: boolean; tools: boolean }
export const DEFAULT_VIEW: ViewState = { list: true, info: true, trade: true, positions: true, tools: true };
const VIEW_ITEMS: [keyof ViewState, string][] = [['list', 'Markets list'], ['info', 'Price details'], ['trade', 'Trade and news'], ['positions', 'Positions strip'], ['tools', 'Drawing tools']];

type Props = {
  store: AccountStore; draw: DrawStore; feed: MarketFeed; acct: Account;
  onAdd: () => void; notesOpen: boolean; onNotes: () => void;
  view: ViewState; onView: (k: keyof ViewState) => void; onResetView: () => void;
  layout: 'single' | 'grid'; onLayout: (l: 'single' | 'grid') => void;
  full: boolean; onFull: () => void;
};

/** Notes, alerts and settings as icons at the end of the chart toolbar. Each popover opens right under its icon. */
export default function TopBar({ feed, acct, store, draw, onAdd, notesOpen, onNotes, view, onView, onResetView, layout, onLayout, full, onFull }: Props) {
  const fs = feed.fs;
  const [setOpen, setSetOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pos = usePopPos(box, setOpen);
  useEffect(() => {
    if (!setOpen) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setSetOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSetOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [setOpen]);

  return (
    <nav id="tbicons" aria-label="Notes, alerts and settings">
      <AlertsMenu feed={feed} draw={draw} store={store} />
      <button className={'ibtn' + (notesOpen ? ' act' : '')} onClick={onNotes} title="Notes" aria-label="Notes" aria-pressed={notesOpen}><Icon n="notes" size={17} /></button>
      <div className="setwrap" ref={box}>
        <button className={'ibtn' + (setOpen ? ' act' : '')} aria-haspopup="dialog" aria-expanded={setOpen} onClick={() => setSetOpen(v => !v)} title="Settings" aria-label="Settings"><Icon n="gear" size={17} /></button>
        {setOpen && <div className="setpop" role="dialog" aria-label="Settings" style={pos}>
          <div className="sgroup">View</div>
          <div className="srow"><label>Charts</label>
            <div className="seg"><button className={layout === 'single' ? 'on' : ''} onClick={() => onLayout('single')}>One</button><button className={layout === 'grid' ? 'on' : ''} onClick={() => onLayout('grid')}>2×2</button></div></div>
          {VIEW_ITEMS.map(([k, label]) => <label key={k} className="srow scheck"><span>{label}</span><input type="checkbox" checked={view[k]} onChange={() => onView(k)} /></label>)}
          <label className="srow scheck"><span>Notes</span><input type="checkbox" checked={notesOpen} onChange={onNotes} /></label>
          <button className="srow sbtn" onClick={onResetView}><span>Reset layout</span></button>
          <div className="sgroup">General</div>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); onFull(); }}><span>{full ? 'Exit full screen' : 'Full screen'}</span><span className="kbd">F</span></button>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); window.dispatchEvent(new Event(TOUR_EVENT)); }}><span>Take the tour</span></button>
          <Link className="srow sbtn" href="/settings" onClick={() => setSetOpen(false)}><span>All settings</span><span className="kbd">Account · AI · Theme</span></Link>
        </div>}
      </div>
    </nav>
  );
}
