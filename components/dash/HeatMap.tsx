'use client';
// The whole market at a glance: one square per market, green when it is up and red when it is down, deeper
// the further it has moved. Every square also carries its number, so direction never rests on colour alone.
import Link from 'next/link';
import { fmt } from '@/lib/format';
import { marketHref } from '@/lib/popout';
import type { Row } from './DashShell';
import { signed } from './markets';

const CRYPTO_SHOWN = 24;   // the busiest coins; the list is kept in that order
// `full` is the move that gets the deepest colour: coins swing far more than the rest
const GROUPS: { name: string; full: number; has: (r: Row) => boolean; most?: number }[] = [
  { name: 'Market', full: 1.5, has: r => r.f.cat !== 'Crypto' && r.f.cat !== 'Stocks' },
  { name: 'Stocks', full: 3, has: r => r.f.cat === 'Stocks' },
  { name: 'Crypto', full: 5, has: r => r.f.cat === 'Crypto', most: CRYPTO_SHOWN },
];

export default function HeatMap({ rows }: { rows: Row[] }) {
  return (
    <section className="heat" aria-label="Market status">
      <div className="dashfilter"><h2>Market status</h2><Link href="/movers" className="seeall">See movers</Link></div>
      {GROUPS.map(g => {
        const all = rows.filter(r => g.has(r) && r.pct != null), shown = all.slice(0, g.most ?? all.length);
        const up = all.filter(r => r.pct! >= 0).length, down = all.length - up;
        if (!all.length) return null;
        return (
          <div key={g.name} className="heatgroup">
            <h3>{g.name}
              <span className="up">▲ {up} up</span><span className="dn">▼ {down} down</span>
              {shown.length < all.length && <small>busiest {shown.length} shown</small>}
            </h3>
            <div className="heatgrid">
              {shown.map(({ f, price, pct }) => (
                <Link key={f.sym} href={marketHref(f)} className={'heatbox ' + (pct! >= 0 ? 'up' : 'dn')} title={`${f.name} · ${fmt(price, f.dec)} · ${signed(pct!, 2)}% since the previous close`}
                  style={{ ['--heat' as string]: `${18 + Math.round(Math.min(1, Math.abs(pct!) / g.full) * 67)}%` }}>
                  <b>{f.sym}</b><span>{signed(pct!, 2)}%</span>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
