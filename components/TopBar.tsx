'use client';
import { FUT_SYMS } from '@/lib/config';
import type { AccountStore } from '@/lib/store';
import BalanceMenu from './BalanceMenu';
import type { MarketFeed } from '@/lib/market';
import { setThemePref, type ThemePref } from '@/lib/theme';
import type { Account } from '@/lib/types';

export default function TopBar({ feed, acct, view, setView, onSymbol, themePref, store, onMove, onAdd }: { store: AccountStore; onMove: () => void; onAdd: () => void; themePref: ThemePref; feed: MarketFeed; acct: Account; view: 'futures' | 'portfolio' | 'watch'; setView: (v: 'futures' | 'portfolio' | 'watch') => void; onSymbol: (s: string) => void }) {
  const fs = feed.fs;
  return (
    <header id="top">
      <div className="brand">
        <div className="logo" style={{ background: fs.color }}>{fs.sym[0]}</div>
        <div><b>{fs.sym}-PERP</b><small>{feed.srcName}</small></div>
        <span className="pill paper">PAPER</span>
      </div>
      {view === 'futures' && <>
        <div className="symtabs">
          {FUT_SYMS.map(s => {
            const open = acct.positions.some(x => x.sym === s.sym);
            return <button key={s.sym} className={s.sym === fs.sym ? 'on' : ''} onClick={() => onSymbol(s.sym)} title={s.name}>{s.sym}{open && <i className="odot" />}</button>;
          })}
        </div>
      </>}
      <div className="grow" />
      <nav className="nav">
        <button className={view === 'futures' ? 'on' : ''} onClick={() => setView('futures')}>Futures</button>
        <button className={view === 'portfolio' ? 'on' : ''} onClick={() => setView('portfolio')}>Portfolio{Object.keys(acct.holdings).length ? <b>{Object.keys(acct.holdings).length}</b> : null}</button>
        <button className={view === 'watch' ? 'on' : ''} onClick={() => setView('watch')}>Watch</button>
      </nav>
      <BalanceMenu store={store} acct={acct} onMove={onMove} onAdd={onAdd} />
      <div className="themesw" role="group" aria-label="Colour theme">
        {([['light', '☀', 'Light'], ['dark', '☾', 'Dark'], ['system', '◐', 'Match system']] as const).map(([k, icon, label]) =>
          <button key={k} className={themePref === k ? 'on' : ''} title={label + ' theme'} aria-label={label + ' theme'} aria-pressed={themePref === k} onClick={() => setThemePref(k)}>{icon}</button>)}
      </div>
    </header>
  );
}
