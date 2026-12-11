'use client';
import { useEffect, useRef, useState } from 'react';
import { START } from '@/lib/config';
import { available, equity, marginUsed, totalUpnl } from '@/lib/engine';
import { sgn, usd } from '@/lib/format';
import type { AccountStore } from '@/lib/store';
import type { Account } from '@/lib/types';

/** Header balance; click it for the account details. */
export default function BalanceMenu({ store, acct, onMove, onAdd }: { store: AccountStore; acct: Account; onMove: () => void; onAdd: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const eq = equity(acct, store.last), up = totalUpnl(acct, store.last), net = eq - START - (acct.deposits ?? 0);
  const profit = Math.max(0, acct.wallet - START - (acct.deposits ?? 0));
  const tone = (v: number) => (v > 0.004 ? 'up' : v < -0.004 ? 'dn' : '');
  const then = (fn: () => void) => () => { setOpen(false); fn(); };

  return (
    <div className="bal" ref={box}>
      <button className={'balbtn' + (open ? ' on' : '')} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <small>Balance</small><b>{usd(eq)}</b>
        {acct.positions.length > 0 && <span className={tone(up)}>{sgn(up)}</span>}
        <i aria-hidden="true">▾</i>
      </button>
      {open && <div className="balpop" role="dialog" aria-label="Account">
        <div className="eq">{usd(eq)}</div>
        <div className={'chg ' + tone(net)}>{sgn(net)} ({net >= 0 ? '+' : ''}{((net / START) * 100).toFixed(2)}%) since start</div>
        <div className="grid2">
          <div><label>Futures wallet</label><span>{usd(acct.wallet)}</span></div>
          <div><label>Available</label><span>{usd(available(acct))}</span></div>
          <div><label>Unrealized P&amp;L</label><span className={tone(up)}>{sgn(up)}</span></div>
          <div><label>Margin in use</label><span>{usd(marginUsed(acct))}</span></div>
          <div><label>Trades</label><span>{acct.trades}</span></div>
          <div><label>Win rate</label><span>{acct.trades ? Math.round((acct.wins / acct.trades) * 100) + '%' : '—'}</span></div>
        </div>
        <div className="moved">
          <div><label>Moved / Investment balance</label><b>{usd(acct.invest)}</b></div>
          <button className="mini accent" onClick={then(onMove)}>⇄ Move money</button>
        </div>
        {profit >= 0.01 && <div className="note">You&apos;re {usd(profit)} above your $100 base, you can move it out.</div>}
        <button className="mini accent wide" onClick={then(onAdd)}>＋ Add paper money</button>
      </div>}
    </div>
  );
}
