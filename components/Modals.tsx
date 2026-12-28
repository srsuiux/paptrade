'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { usd } from '@/lib/format';
import { useAccount } from '@/lib/hooks';
import type { AccountStore } from '@/lib/store';
import { X } from 'lucide-react';
import ConfirmModal from './ConfirmModal';

/** A window in the middle of the screen, or with `drawer` a sidebar on the right (closed by Escape too). */
function Modal({ title, onClose, drawer, children }: { title: string; onClose: () => void; drawer?: boolean; children: ReactNode }) {
  useEffect(() => {
    if (!drawer) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [drawer, onClose]);
  return (
    <div className={'modalBg' + (drawer ? ' drawer' : '')} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal"><div className="mh"><b>{title}</b><button className="ghost" aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button></div>{children}</div>
    </div>
  );
}
/* ---------------- add paper money ---------------- */
const ADD_OPTS: [number, string][] = [[100, '100'], [500, '500'], [1e3, '1K'], [1e5, '100K'], [1e6, '1M'], [1e9, '1B']];
export function AddFundsModal({ store, onClose, drawer }: { store: AccountStore; onClose: () => void; drawer?: boolean }) {
  const acct = useAccount(store), [reset, setReset] = useState(false);
  return (
    <Modal title="Add practice balance" onClose={onClose} drawer={drawer}>
      <div className="note" style={{ marginTop: 0 }}>Free practice balance, added to your portfolio ({usd(acct.wallet)} now).</div>
      <div className="addopts">
        {ADD_OPTS.map(([v, label]) => <button key={v} onClick={() => { if (store.addFunds(v)) onClose(); }}><b>+${label}</b><small>to futures wallet</small></button>)}
      </div>
      <button className="mini wide dnbtn" onClick={() => setReset(true)}>Reset balance to $0</button>
      {reset && <ConfirmModal title="Reset balance to $0?" body="Your open positions will be removed. This cannot be undone." confirm="Reset balance" danger onCancel={() => setReset(false)} onConfirm={() => { store.resetBalance(); onClose(); }} />}
    </Modal>
  );
}
