'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { CATEGORIES, type Category } from '@/lib/config';
import { useDash } from './DashShell';
import { MarketRow, PriceNote } from './markets';
import { RowBones } from './Skeleton';

/** Every market's price on one screen. */
export default function WatchlistView() {
  const { rows, loading, find, addCoin } = useDash();
  const [cat, setCat] = useState<Category | 'All'>('All');
  const q = find.trim().toLowerCase();
  const match = rows.filter(({ f }) => (cat === 'All' || f.cat === cat) && (!q || f.sym.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)));

  return (
    <main className="dashmain page">
      <div className="dashfilter">
        <div className="dchips" role="group" aria-label="Market group">
          {(['All', ...CATEGORIES] as const).map(c => <button key={c} className={cat === c ? 'on' : ''} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>
        <button className="mini" onClick={() => addCoin('Crypto')}><Plus />Coin</button>
        <button className="mini" onClick={() => addCoin('Stocks')}><Plus />Stock</button>
      </div>
      <section aria-label="Watchlist">
        {loading ? <RowBones n={8} /> : match.map(r => <MarketRow key={r.f.sym} row={r} />)}
        {!loading && !match.length && <p className="dashnote">No market matches. Use Coin or Stock to add one.</p>}
      </section>
      <PriceNote />
    </main>
  );
}
