'use client';
import { useEffect, useRef, useState } from 'react';
import type { AccountStore } from '@/lib/store';
import type { MarketFeed } from '@/lib/market';
import { setThemePref, type ThemePref } from '@/lib/theme';
import type { Account } from '@/lib/types';
import type { DrawStore } from '@/lib/drawStore';
import AlertsMenu from './AlertsMenu';

type Props = {
  store: AccountStore; draw: DrawStore; feed: MarketFeed; acct: Account; themePref: ThemePref;
  onAdd: () => void; notesOpen: boolean; onNotes: () => void;
  full: boolean; onFull: () => void;
};

/** The one navigation bar: a floating dock at the bottom of the page. Everything generic lives in Settings. */
export default function TopBar({ feed, acct, store, draw, themePref, onAdd, notesOpen, onNotes, full, onFull }: Props) {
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
          <div className="srow"><label htmlFor="themeSel">Appearance</label>
            <select id="themeSel" value={themePref} onChange={e => setThemePref(e.target.value as ThemePref)}>
              {([['light', '☀ Light'], ['black', '☾ Dark'], ['system', '◐ System']] as const).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select></div>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); onFull(); }}><span>{full ? 'Exit full screen' : 'Full screen'}</span><span className="kbd">F</span></button>
        </div>}
      </div>
    </nav>
  );
}
