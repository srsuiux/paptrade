'use client';
import Link from 'next/link';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { fmt } from '@/lib/format';
import { marketHref } from '@/lib/popout';
import { useDash, type Row } from './DashShell';
import { PriceNote, arrow, movers, signed, tone } from './markets';
import Spark from './Spark';
import { CardBones } from './Skeleton';

function Card({ row: { f, price, abs, pct, prev, spark } }: { row: Row }) {
  return (
    <Link href={marketHref(f)} className="mvcard">
      <span className="mhead"><i className="wlico" style={{ background: f.color }}>{f.sym[0]}</i><span><b>{f.name}</b><small>{f.sym}</small></span></span>
      <Spark values={spark} prev={prev} up={(pct ?? 0) >= 0} />
      <span className="mvfoot">
        <b>{fmt(price, f.dec)}</b>
        <span className={'mvchg ' + tone(pct)} title={abs == null ? undefined : signed(abs, Math.min(f.dec, 5))}>{arrow(pct!)}{signed(pct!, 2)}%</span>
      </span>
    </Link>
  );
}

function Group({ title, up, rows }: { title: string; up: boolean; rows: Row[] }) {
  return (
    <section aria-label={title}>
      <h2 className="mvtitle">{up ? <TrendingUp className="up" aria-hidden="true" /> : <TrendingDown className="dn" aria-hidden="true" />}{title}<small>{rows.length}</small></h2>
      {rows.length ? <div className="mvgrid">{rows.map(r => <Card key={r.f.sym} row={r} />)}</div> : <p className="dashnote">None right now.</p>}
    </section>
  );
}

/** Every market that has moved today: the risers on top, the fallers below, biggest moves first. */
export default function MoversView() {
  const { rows, loading } = useDash();
  const { moved, gainers, losers } = movers(rows);

  return (
    <main className="dashmain page">
      {loading ? <CardBones n={8} /> : moved.length ? <>
        <Group title="Top gainers" up rows={gainers} />
        <Group title="Top losers" up={false} rows={losers} />
      </> : <p className="dashnote">No prices yet. Retrying.</p>}
      <PriceNote />
    </main>
  );
}
