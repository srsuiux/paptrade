'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { FEE, RRS, SLS, TEMPLATES } from '@/lib/config';
import { autoLevels, liqPrice, maxMargin } from '@/lib/engine';
import { fmt, usd } from '@/lib/format';
import type { MarketFeed } from '@/lib/market';
import PriceCard from './PriceCard';
import NewsFeed from './NewsFeed';
import type { Account, Side, Template, TpSl } from '@/lib/types';

interface Props {
  feed: MarketFeed; acct: Account;
  lev: number; setLev: (n: number) => void; margin: string; setMargin: (s: string) => void;
  tpsl: TpSl; setTpsl: (t: TpSl) => void;
  onOpen: (side: Side, tpl?: Template) => void;
}

type SecId = 'quick' | 'order' | 'feed';
const OPEN_KEY = 'papertrader.side.open';

function Group({ id, title, summary, open, toggle, children }: { id: SecId; title: ReactNode; summary: ReactNode; open: SecId | null; toggle: (id: SecId) => void; children: ReactNode }) {
  const on = open === id;
  return (
    <section className={'acc' + (on ? ' open' : '')}>
      <h3><button id={'acc-h-' + id} aria-expanded={on} aria-controls={'acc-b-' + id} onClick={() => toggle(id)}>
        <span className="t">{title}</span><span className="s">{summary}</span><i aria-hidden="true">›</i>
      </button></h3>
      {on && <div className="body" id={'acc-b-' + id} role="region" aria-labelledby={'acc-h-' + id}>{children}</div>}
    </section>
  );
}

export default function OrderPanel({ feed, acct, lev, setLev, margin, setMargin, tpsl, setTpsl, onOpen }: Props) {
  const fs = feed.fs, dec = fs.dec, p = feed.mkt.price;
  const canTrade = p != null && feed.mode !== 'connecting';
  const marg = parseFloat(margin) || 0, notional = marg * lev;

  // one group open at a time; the choice is remembered
  const [open, setOpen] = useState<SecId | null>('quick');
  useEffect(() => { try { const v = localStorage.getItem(OPEN_KEY); if (v === 'quick' || v === 'order' || v === 'feed' || v === '') setOpen(v || null); } catch { /* ignore */ } }, []);
  const toggle = (id: SecId) => {
    const next = open === id ? null : id; setOpen(next);
    try { localStorage.setItem(OPEN_KEY, next ?? ''); } catch { /* ignore */ }
  };
  const group = { open, toggle };

  const patch = (x: Partial<TpSl>) => setTpsl({ ...tpsl, ...x });
  const fillTp = (rr: number, slTxt: string) => {
    const sl = parseFloat(slTxt); if (!(sl > 0) || !p) return '';
    return (p + (sl < p ? 1 : -1) * Math.abs(p - sl) * rr).toFixed(dec);
  };

  return (
    <aside id="side">
      <PriceCard feed={feed} />

      <Group {...group} id="quick" title="Quick trades" summary={fs.sym}>
        <div className="tpls">
          {TEMPLATES.map(t => {
            const risk = usd((t.margin * t.lev * t.sl) / 100), gain = usd((t.margin * t.lev * t.sl * t.rr) / 100);
            return (
              <div key={t.name} className={'tpl' + (t.best ? ' best' : '')} title={`$${t.margin} margin · ${t.lev}x · SL ${t.sl}% · TP ${+(t.sl * t.rr).toFixed(2)}%`}>
                <div className="nm"><em>1:{t.rr}</em>{t.name}</div>
                <div className="meta"><span className="dn">−{risk}</span> · <span className="up">+{gain}</span></div>
                <div className="go"><button className="l" disabled={!canTrade} onClick={() => onOpen('long', t)}>Long</button><button className="s" disabled={!canTrade} onClick={() => onOpen('short', t)}>Short</button></div>
              </div>
            );
          })}
        </div>
        <div className="note">Market entry with TP / SL set. ${TEMPLATES[0].margin} margin at {TEMPLATES[0].lev}x; hover a row for distances.</div>
      </Group>

      <Group {...group} id="order" title="Market order" summary={`${fs.sym} · $${marg} · ${lev}x`}>
        <div className="lbl"><span>Leverage</span><b>{lev}x</b></div>
        <input type="range" min={1} max={50} value={lev} onChange={e => setLev(+e.target.value)} />
        <div className="chips">{[2, 5, 10, 25, 50].map(l => <button key={l} className={l === lev ? 'on' : ''} onClick={() => setLev(l)}>{l}x</button>)}</div>

        <div className="lbl"><span>Margin (USD)</span><span>Max {usd(maxMargin(acct, lev))}</span></div>
        <input type="number" value={margin} min={1} step={0.01} onChange={e => setMargin(e.target.value)} />
        <div className="chips">{[0.25, 0.5, 0.75, 1].map(x => <button key={x} onClick={() => setMargin((Math.floor(maxMargin(acct, lev) * x * 100) / 100).toFixed(2))}>{x === 1 ? 'Max' : x * 100 + '%'}</button>)}</div>

        <div className="lbl"><span>Take profit / Stop loss</span></div>
        <div className="seg tpmode">
          {(['off', 'auto', 'manual'] as const).map(m => <button key={m} className={tpsl.mode === m ? 'on' : ''} onClick={() => patch({ mode: m })}>{m === 'off' ? 'None' : m === 'auto' ? 'Auto · ratio' : 'Manual'}</button>)}
        </div>
        {tpsl.mode === 'auto' && <>
          <div className="lbl"><span>Stop distance from entry</span><b>{tpsl.sl}%</b></div>
          <div className="chips">{SLS.map(v => <button key={v} className={v === tpsl.sl ? 'on' : ''} onClick={() => patch({ sl: v })}>{v}%</button>)}</div>
        </>}
        {tpsl.mode !== 'off' && <>
          <div className="lbl"><span>{tpsl.mode === 'manual' ? 'Auto-fill take profit with ratio' : 'Reward : Risk'}</span><b>1 : {tpsl.rr}</b></div>
          <div className="chips">{RRS.map(v => <button key={v} className={v === tpsl.rr ? 'on' : ''} onClick={() => patch({ rr: v, ...(tpsl.mode === 'manual' ? { manualTp: fillTp(v, tpsl.manualSl) } : {}) })}>1:{v}</button>)}</div>
        </>}
        {tpsl.mode === 'manual' && (
          <div className="grid2" style={{ marginTop: 10 }}>
            <div><label>Stop loss (price)</label><input type="number" step="any" placeholder="type a price" value={tpsl.manualSl} onChange={e => patch({ manualSl: e.target.value, manualTp: fillTp(tpsl.rr, e.target.value) })} /></div>
            <div><label>Take profit (price)</label><input type="number" step="any" placeholder="auto-fills" value={tpsl.manualTp} onChange={e => patch({ manualTp: e.target.value })} /></div>
          </div>
        )}
        <TpPreview tpsl={tpsl} p={p} lev={lev} notional={notional} dec={dec} />

        <div className="sum">
          <div>Entry (market)<span>{p ? fmt(p, dec) : '—'}</span></div>
          <div>Position size<span>{usd(notional)}</span></div>
          <div>Liq. price · Long<span className="dn">{p ? fmt(liqPrice('long', p, lev), dec) : '—'}</span></div>
          <div>Liq. price · Short<span className="dn">{p ? fmt(liqPrice('short', p, lev), dec) : '—'}</span></div>
        </div>
        <details className="more">
          <summary>More details</summary>
          <div className="sum">
            <div>Size in {fs.sym}<span>{p ? (notional / p).toFixed(fs.qtyDec) : '—'}</span></div>
            <div>Open fee (0.05%)<span>{usd(notional * FEE, 3)}</span></div>
          </div>
          <div className="note">Practice only, no real money. Isolated margin, 0.05% taker fee per side. One symbol at a time: close your trade before switching coins.</div>
        </details>
        <div className="btns"><button id="btnLong" disabled={!canTrade} onClick={() => onOpen('long')}>Long</button><button id="btnShort" disabled={!canTrade} onClick={() => onOpen('short')}>Short</button></div>
      </Group>

      <Group {...group} id="feed" title="Feed" summary="Market news">
        <NewsFeed />
      </Group>
    </aside>
  );
}

function TpPreview({ tpsl, p, lev, notional, dec }: { tpsl: TpSl; p: number | null; lev: number; notional: number; dec: number }) {
  if (!p) return <div className="tpprev" />;
  if (tpsl.mode === 'off') return <div className="tpprev"><span className="warn">No exit orders. You must close this trade yourself (or get liquidated).</span></div>;
  if (tpsl.mode === 'auto') {
    return (
      <div className="tpprev">
        <div className="hd">1 : {tpsl.rr} · risk {usd((notional * tpsl.sl) / 100)} to make {usd((notional * tpsl.sl * tpsl.rr) / 100)}</div>
        {(['long', 'short'] as const).map(side => {
          const lv = autoLevels(side, p, liqPrice(side, p, lev), tpsl.sl, tpsl.rr);
          return <div className="r" key={side}><b className={side}>{side === 'long' ? 'Long' : 'Short'}</b><span>SL {fmt(lv.sl, dec)} · TP {fmt(lv.tp, dec)}{lv.capped && <i className="warn"> (stop tightened: liq is close)</i>}</span></div>;
        })}
      </div>
    );
  }
  const tp = parseFloat(tpsl.manualTp), sl = parseFloat(tpsl.manualSl);
  if (!(sl > 0) && !(tp > 0)) return <div className="tpprev"><span>Type a stop-loss price. Take profit fills itself at 1 : {tpsl.rr}. You can still edit it.</span></div>;
  const side: Side = (sl > 0 ? sl < p : tp > p) ? 'long' : 'short', liq = liqPrice(side, p, lev);
  let bad = '';
  if (sl > 0 && (side === 'long' ? sl >= p || sl <= liq : sl <= p || sl >= liq)) bad = 'Stop loss must sit between entry and liquidation (' + fmt(liq, dec) + ').';
  if (tp > 0 && (side === 'long' ? tp <= p : tp >= p)) bad = 'Take profit is on the wrong side of the entry price.';
  const head = <div className="hd"><span className={side}>{side === 'long' ? 'Long' : 'Short'}</span> setup</div>;
  if (bad) return <div className="tpprev">{head}<span className="warn">{bad}</span></div>;
  const rd = sl > 0 ? Math.abs(p - sl) : 0, wd = tp > 0 ? Math.abs(tp - p) : 0, $d = (d: number) => usd((notional * d) / p);
  return (
    <div className="tpprev">{head}
      {rd > 0 && <div className="r"><span>Risk</span><span className="dn">−{$d(rd)} ({((rd / p) * 100).toFixed(2)}%)</span></div>}
      {wd > 0 && <div className="r"><span>Reward</span><span className="up">+{$d(wd)} ({((wd / p) * 100).toFixed(2)}%)</span></div>}
      {rd > 0 && wd > 0 && <div className="r"><span>Ratio</span><span className={wd / rd >= 2 ? 'up' : 'warn'}>1 : {(wd / rd).toFixed(2)}</span></div>}
    </div>
  );
}
