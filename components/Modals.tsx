'use client';
import { useState, type ReactNode } from 'react';
import { SPOT_FEE, START, SPOT_COINS, spotOf } from '@/lib/config';
import { available } from '@/lib/engine';
import { fmt, sgn, usd } from '@/lib/format';
import { useAccount, useSpot } from '@/lib/hooks';
import type { SpotPrices } from '@/lib/spot';
import type { AccountStore } from '@/lib/store';
import ConfirmModal from './ConfirmModal';

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modalBg" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal"><div className="mh"><b>{title}</b><button className="ghost" onClick={onClose}>✕</button></div>{children}</div>
    </div>
  );
}
const cents = (n: number) => Math.floor(Math.max(0, n) * 100) / 100;

/* ---------------- add paper money ---------------- */
const ADD_OPTS: [number, string][] = [[100, '100'], [500, '500'], [1e3, '1K'], [1e5, '100K'], [1e6, '1M'], [1e9, '1B']];
export function AddFundsModal({ store, onClose }: { store: AccountStore; onClose: () => void }) {
  const acct = useAccount(store), [reset, setReset] = useState(false);
  return (
    <Modal title="Add practice money" onClose={onClose}>
      <div className="note" style={{ marginTop: 0 }}>Free practice money, added to your futures wallet ({usd(acct.wallet)} now). You can move it to Investments afterwards.</div>
      <div className="addopts">
        {ADD_OPTS.map(([v, label]) => <button key={v} onClick={() => { if (store.addFunds(v)) onClose(); }}><b>+${label}</b><small>to futures wallet</small></button>)}
      </div>
      <button className="mini wide dnbtn" onClick={() => setReset(true)}>Reset balance to $0</button>
      {reset && <ConfirmModal title="Reset balance to $0?" body="Your open positions and holdings will be removed. This cannot be undone." confirm="Reset balance" danger onCancel={() => setReset(false)} onConfirm={() => { store.resetBalance(); onClose(); }} />}
    </Modal>
  );
}

/* ---------------- move money between wallets ---------------- */
export function MoveMoneyModal({ store, onClose, initial = 'toInvest' }: { store: AccountStore; onClose: () => void; initial?: 'toInvest' | 'toFutures' }) {
  const acct = useAccount(store);
  const [dir, setDir] = useState(initial);
  const [amt, setAmt] = useState('10');
  const max = dir === 'toInvest' ? cents(available(acct)) : cents(acct.invest);
  const profit = cents(Math.min(Math.max(0, acct.wallet - START - (acct.deposits ?? 0)), available(acct)));
  const n = parseFloat(amt) || 0;
  const bad = n < 0.01 ? 'Enter at least $0.01' : n > max + 1e-9 ? (dir === 'toInvest' ? 'More than is free in your futures wallet' : 'More than your investment balance') : '';
  return (
    <Modal title="Move money" onClose={onClose}>
      <div className="seg two">
        <button className={dir === 'toInvest' ? 'on' : ''} onClick={() => setDir('toInvest')}>Futures → Investment</button>
        <button className={dir === 'toFutures' ? 'on' : ''} onClick={() => setDir('toFutures')}>Investment → Futures</button>
      </div>
      <div className="flow">
        <div className={'box' + (dir === 'toInvest' ? ' from' : ' to')}><label>Futures wallet</label><b>{usd(acct.wallet)}</b><small>{usd(available(acct))} free</small></div>
        <div className="arrow">{dir === 'toInvest' ? '→' : '←'}</div>
        <div className={'box' + (dir === 'toInvest' ? ' to' : ' from')}><label>Investment balance</label><b>{usd(acct.invest)}</b><small>to buy coins</small></div>
      </div>
      <div className="lbl"><span>Amount (USD)</span><span>Max {usd(max)}</span></div>
      <input type="number" autoFocus value={amt} min={0} step={0.01} onChange={e => setAmt(e.target.value)} />
      <div className="chips">
        {[5, 10, 25].map(v => <button key={v} onClick={() => setAmt(String(Math.min(v, max)))}>${v}</button>)}
        <button onClick={() => setAmt((max / 2).toFixed(2))}>Half</button>
        <button onClick={() => setAmt(max.toFixed(2))}>All</button>
        {dir === 'toInvest' && profit >= 0.01 && <button className="on" onClick={() => setAmt(profit.toFixed(2))}>My profit {usd(profit)}</button>}
      </div>
      {dir === 'toInvest' && available(acct) < acct.wallet - 1e-9 && <div className="note">Money held as margin in open trades can&apos;t be moved until they close.</div>}
      {bad && <div className="note warn">{bad}</div>}
      <button className="primary" disabled={!!bad} onClick={() => { if (store.transfer(dir, n)) onClose(); }}>Move {usd(n)}</button>
    </Modal>
  );
}

/* ---------------- buy / sell a coin at the current market price ---------------- */
export function TradeModal({ store, spot, sym, initial, onClose, onMove }: { store: AccountStore; spot: SpotPrices; sym: string; initial: 'buy' | 'sell'; onClose: () => void; onMove: () => void }) {
  const acct = useAccount(store);
  useSpot(spot);
  const [side, setSide] = useState(initial);
  const [coin, setCoin] = useState(sym);
  const [amt, setAmt] = useState('10');
  const [pct, setPct] = useState(1);
  const c = spotOf(coin), price = spot.prices[coin], h = acct.holdings[coin];
  const n = parseFloat(amt) || 0, fee = n * SPOT_FEE;
  const qtySell = h ? h.qty * pct : 0, gross = qtySell * (price ?? 0), costOut = h ? h.cost * pct : 0, pnl = gross - gross * SPOT_FEE - costOut;
  const buyBad = !price ? 'Waiting for a price…' : n < 1 ? 'Minimum buy is $1' : n > acct.invest + 1e-9 ? 'Not enough investment balance' : '';
  const sellBad = !price ? 'Waiting for a price…' : !h ? `You don't hold any ${coin}` : '';
  return (
    <Modal title={side === 'buy' ? `Buy ${coin}` : `Sell ${coin}`} onClose={onClose}>
      <div className="seg two">
        <button className={side === 'buy' ? 'on' : ''} onClick={() => setSide('buy')}>Buy</button>
        <button className={side === 'sell' ? 'on' : ''} onClick={() => setSide('sell')}>Sell</button>
      </div>
      <div className="lbl"><span>Coin</span><b>{price ? '$' + fmt(price, c.dec) : '—'}</b></div>
      <select value={coin} onChange={e => setCoin(e.target.value)}>{SPOT_COINS.map(x => <option key={x.sym} value={x.sym}>{x.sym} · {x.name}</option>)}</select>
      <div className="note" style={{ marginTop: 6 }}>Executes instantly at the current market price. No leverage, no stop-loss.</div>

      {side === 'buy' ? <>
        <div className="lbl"><span>Spend (USD)</span><span>Balance {usd(acct.invest)}</span></div>
        <input type="number" autoFocus value={amt} min={1} step={0.01} onChange={e => setAmt(e.target.value)} />
        <div className="chips">
          {[0.25, 0.5, 0.75, 1].map(x => <button key={x} onClick={() => setAmt(cents(acct.invest * x).toFixed(2))}>{x === 1 ? 'All' : x * 100 + '%'}</button>)}
        </div>
        <div className="sum">
          <div>You receive<span>{price ? ((n - fee) / price).toFixed(c.qtyDec) : '—'} {coin}</span></div>
          <div>Fee (0.1%)<span>{usd(fee, 3)}</span></div>
          <div>Balance after<span>{usd(acct.invest - n)}</span></div>
        </div>
        {acct.invest < 1 && <div className="note warn">Your investment balance is empty. <a onClick={() => { onClose(); onMove(); }}>Move money in</a> first.</div>}
        {buyBad && acct.invest >= 1 && <div className="note warn">{buyBad}{n > acct.invest + 1e-9 && <> · <a onClick={() => { onClose(); onMove(); }}>Move more money</a></>}</div>}
        <button className="primary up" disabled={!!buyBad} onClick={() => { if (store.buy(coin, n, price)) onClose(); }}>Buy {coin} for {usd(n)}</button>
      </> : <>
        <div className="lbl"><span>You hold</span><span>{h ? h.qty.toFixed(c.qtyDec) : '0'} {coin}</span></div>
        <div className="chips">{[0.25, 0.5, 0.75, 1].map(x => <button key={x} className={pct === x ? 'on' : ''} onClick={() => setPct(x)}>{x === 1 ? 'All' : x * 100 + '%'}</button>)}</div>
        <div className="sum">
          <div>Selling<span>{qtySell.toFixed(c.qtyDec)} {coin}</span></div>
          <div>Proceeds (after 0.1% fee)<span>{usd(gross - gross * SPOT_FEE)}</span></div>
          <div>Profit / loss<span className={pnl >= 0 ? 'up' : 'dn'}>{sgn(pnl)}</span></div>
        </div>
        {sellBad && <div className="note warn">{sellBad}</div>}
        <button className="primary dn" disabled={!!sellBad} onClick={() => { if (store.sell(coin, qtySell, price)) onClose(); }}>Sell {coin}</button>
      </>}
    </Modal>
  );
}
