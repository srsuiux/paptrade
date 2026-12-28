'use client';
import { useEffect, useRef, useState } from 'react';
import { START } from '@/lib/config';
import { available, equity, marginUsed, totalUpnl } from '@/lib/engine';
import { sgn, usd } from '@/lib/format';
import type { AccountStore } from '@/lib/store';
import type { Account } from '@/lib/types';
import { Download, Plus } from 'lucide-react';
import ConfirmModal from './ConfirmModal';

/** Header balance with a deposit button beside it; either opens the account details. */
export default function BalanceMenu({ store, acct, onAdd }: { store: AccountStore; acct: Account; onAdd: () => void }) {
  const [open, setOpen] = useState(false), [reset, setReset] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const eq = equity(acct, store.last), up = totalUpnl(acct, store.last), net = eq - START - (acct.deposits ?? 0);
  const tone = (v: number) => (v > 0.004 ? 'up' : v < -0.004 ? 'dn' : '');
  const then = (fn: () => void) => () => { setOpen(false); fn(); };

  return (
    <div className="bal below" ref={box}>
      {reset && <ConfirmModal title="Reset balance to $0?" body="Your open positions will be removed. This cannot be undone." confirm="Reset balance" danger onCancel={() => setReset(false)} onConfirm={() => { setReset(false); store.resetBalance(); }} />}
      <button className={'baldep' + (open ? ' on' : '')} title="Deposit" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}><Download aria-hidden="true" /><span>Deposit</span></button>
      <button className={'balgold' + (open ? ' on' : '')} title="Account details" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        {usd(eq)}
      </button>
      {open && <div className="balpop" role="dialog" aria-label="Account">
        <div className="eq">{usd(eq)}</div>
        <div className={'chg ' + tone(net)}>{sgn(net)} ({net >= 0 ? '+' : ''}{((net / Math.max(START + (acct.deposits ?? 0), 1)) * 100).toFixed(2)}%) since start</div>
        <div className="grid2">
          <div><label>Futures wallet</label><span>{usd(acct.wallet)}</span></div>
          <div><label>Available</label><span>{usd(available(acct))}</span></div>
          <div><label>Unrealized P&amp;L</label><span className={tone(up)}>{sgn(up)}</span></div>
          <div><label>Margin in use</label><span>{usd(marginUsed(acct))}</span></div>
          <div><label>Trades</label><span>{acct.trades}</span></div>
          <div><label>Win rate</label><span>{acct.trades ? Math.round((acct.wins / acct.trades) * 100) + '%' : '—'}</span></div>
        </div>
        <button className="mini accent wide" onClick={then(onAdd)}><Plus size={14} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> Add practice balance</button>
        <button className="mini wide dnbtn" onClick={() => { setOpen(false); setReset(true); }}>Reset balance to $0</button>
      </div>}
    </div>
  );
}
