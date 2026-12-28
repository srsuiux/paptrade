'use client';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, TrendingDown, TrendingUp } from 'lucide-react';
import { fmt } from '@/lib/format';
import { marketHref } from '@/lib/popout';
import type { Row } from './DashShell';
import Spark from './Spark';

export const signed = (v: number, d: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
export const tone = (v: number | null) => (v == null ? '' : v >= 0 ? 'up' : 'dn');
export const arrow = (v: number) => (v >= 0 ? <ArrowUpRight aria-label="up" /> : <ArrowDownRight aria-label="down" />);   // direction never rests on colour alone

/** Markets that moved, biggest rise first, split into the ones up and the ones down. */
export function movers(rows: Row[]) {
  const moved = rows.filter(r => r.pct != null).sort((a, b) => b.pct! - a.pct!);
  return { moved, gainers: moved.filter(r => r.pct! > 0), losers: moved.filter(r => r.pct! < 0).reverse() };
}

/** The biggest moves one way: the market, its price and how far it has moved. */
export function Movers({ title, rows, up }: { title: string; rows: Row[]; up: boolean }) {
  return (
    <section className="panel movers" aria-label={title}>
      <h2>{up ? <TrendingUp className="up" aria-hidden="true" /> : <TrendingDown className="dn" aria-hidden="true" />}{title}</h2>
      {rows.length ? rows.map(({ f, price, pct }) => (
        <Link key={f.sym} href={marketHref(f)} className="mover" title={`${f.name} ${signed(pct!, 2)}% since the previous close`}>
          <i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i>
          <span><b>{f.sym}</b><small>{f.name}</small></span>
          <span className="mvnum"><b>{fmt(price, f.dec)}</b><em className={tone(pct)}>{signed(pct!, 2)}%</em></span>
        </Link>
      )) : <p className="dashnote">None right now.</p>}
    </section>
  );
}

/** One market in a list; the row opens its chart. */
export function MarketRow({ row: { f, price, abs, pct, prev, spark } }: { row: Row }) {
  return (
    <Link href={marketHref(f)} className="wrow">
      <span className="mhead"><i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i><span><b>{f.name}</b><small>{f.sym}</small></span></span>
      <span className="wprice">{fmt(price, f.dec)}</span>
      <Spark values={spark} prev={prev} up={(pct ?? 0) >= 0} />
      <span className={'wchg ' + tone(pct)} title={abs == null ? undefined : signed(abs, Math.min(f.dec, 5))}>{pct == null ? '—' : <>{arrow(pct)}{signed(pct, 2)}%</>}</span>
    </Link>
  );
}

export const PriceNote = () => <p className="dashnote">Prices from Yahoo Finance and Coinbase. Some markets are delayed by up to 15 minutes. Change is since the previous close.</p>;
