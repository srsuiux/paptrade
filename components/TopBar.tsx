'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { AccountStore } from '@/lib/store';
import type { MarketFeed } from '@/lib/market';
import { setThemePref, type ThemePref } from '@/lib/theme';
import type { Account } from '@/lib/types';
import type { DrawStore } from '@/lib/drawStore';
import AlertsMenu from './AlertsMenu';
import { TOUR_EVENT } from './Tour';
import { DatabasePanel } from './LocalDbGate';
import Icon from './Icon';
import { openSettings } from './AiSettings';
import { loadAi, providerOf } from '@/lib/llm';
import { usePopPos } from './usePopPos';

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

/** Notes, alerts and settings as icons at the end of the chart toolbar. Each popover opens right under its icon. */
export default function TopBar({ feed, acct, store, draw, themePref, onAdd, notesOpen, onNotes, view, onView, onResetView, layout, onLayout, full, onFull, user, onSignOut }: Props) {
  const fs = feed.fs;
  const [setOpen, setSetOpen] = useState(false), [wipe, setWipe] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pos = usePopPos(box, setOpen);
  const streak = useQuestStreak();
  useEffect(() => {
    if (!setOpen) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setSetOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSetOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [setOpen]);

  return (
    <nav id="tbicons" aria-label="Notes, alerts and settings">
      {wipe && <DatabasePanel user={user} onClose={() => setWipe(false)} />}
      <Link href="/trade-practice-gamified" className="ibtn quest" title="Trade Quest: practise BTC and ETH calls as a game" aria-label="Trade Quest">
        <Icon n="trophy" size={17} />{streak > 0 && <span className="abadge">{streak}</span>}
      </Link>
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
          <div className="srow"><label htmlFor="themeSel">Appearance</label>
            <select id="themeSel" value={themePref} onChange={e => setThemePref(e.target.value as ThemePref)}>
              {([['light', '☀ Light'], ['black', '☾ Dark'], ['system', '◐ System']] as const).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select></div>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); onFull(); }}><span>{full ? 'Exit full screen' : 'Full screen'}</span><span className="kbd">F</span></button>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); window.dispatchEvent(new Event(TOUR_EVENT)); }}><span>Take the tour</span></button>
          <Link className="srow sbtn" href="/trade-practice-gamified" onClick={() => setSetOpen(false)}><span>Trade Quest (practice game)</span><span className="kbd">BTC · ETH</span></Link>
          <div className="sgroup">AI analyst</div>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); openSettings(); }}><span>AI model and key…</span><AiStatus /></button>
          <div className="sgroup">Account</div>
          <div className="srow"><span>Practising as</span><b>{user}</b></div>
          <button className="srow sbtn" onClick={onSignOut}><span>Sign out</span></button>
          <button className="srow sbtn" onClick={() => { setSetOpen(false); setWipe(true); }}><span>Database and backup…</span></button>
          <div className="note" style={{ padding: '2px 10px 6px', fontSize: 11, color: 'var(--muted)' }}>Everything is saved in a local database on this device.</div>
        </div>}
      </div>
    </nav>
  );
}

/** Which provider the analyst uses, if one is set up. Shown only while the menu is open, so it is always current. */
function AiStatus() {
  const c = loadAi();
  return <span className="kbd">{c.key && c.model ? providerOf(c.provider).label : 'Not set'}</span>;
}

/** Trade Quest's day streak, read after mount so the server and first render agree. */
function useQuestStreak() {
  const [n, setN] = useState(0);
  useEffect(() => {
    try { const g = JSON.parse(localStorage.getItem('papertrader.game.v1') || 'null'); if (g && typeof g.streak === 'number') setN(g.streak); } catch { /* no game yet */ }
  }, []);
  return n;
}
