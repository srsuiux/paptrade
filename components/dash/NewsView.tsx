'use client';
// Headlines that can move markets, from publishers' public feeds. Each card opens the article at its source.
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { MARKET_CATEGORIES, type MarketCategory, type NewsResult } from '@/lib/news';
import { CardBones } from './Skeleton';

const ago = (ts: number) => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

// kept between visits to the page, so only the first one waits
let seen: NewsResult<MarketCategory> | null = null;

export default function NewsView() {
  const [data, setData] = useState<NewsResult<MarketCategory> | null>(() => seen);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [cat, setCat] = useState<MarketCategory | 'All'>('All');
  const [important, setImportant] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/news?scope=markets', { cache: 'no-store' });
      if (!r.ok) throw new Error(`error ${r.status}`);
      seen = await r.json(); setData(seen); setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'failed'); }   // the last stories stay on screen
    setBusy(false);
  }, []);
  // publishers are asked at most once a minute, so this is as fresh as the feeds get
  useEffect(() => { void load(); const t = setInterval(() => void load(), 60_000); return () => clearInterval(t); }, [load]);

  const all = data?.items ?? [];
  const items = all.filter(n => (cat === 'All' || n.category === cat) && (!important || n.high));

  return (
    <main className="dashmain page">
      <div className="dashfilter">
        <div className="dchips" role="group" aria-label="News category">
          {(['All', ...MARKET_CATEGORIES] as const).map(c => <button key={c} className={cat === c ? 'on' : ''} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}{data && ` · ${c === 'All' ? all.length : all.filter(n => n.category === c).length}`}</button>)}
          <button className={important ? 'on' : ''} aria-pressed={important} onClick={() => setImportant(v => !v)}>High impact only</button>
        </div>
      </div>
      <div className="dashfilter">
        <p className="dashnote">{data ? `Updated ${new Date(data.fetchedAt).toLocaleTimeString()}` : error ? '' : 'Fetching…'}</p>
        <button className="mini" disabled={busy} onClick={() => void load()}><RefreshCw />Refresh</button>
      </div>

      {error && <p className="dashnote dn" role="alert">Could not load the news: {error}. Trying again in a minute.</p>}
      {!data && !error ? <CardBones n={9} /> : (
        <div className="nwgrid">
          {items.map(n => (
            <a key={n.link} className="nwcard" href={n.link} target="_blank" rel="noopener noreferrer">
              <span className="nwmeta"><b>{n.category}</b>{n.high && <em>High impact</em>}<span>{ago(n.ts)}</span></span>
              <span className="nwtitle">{n.title}</span>
              <span className="nwsrc">{n.source}</span>
            </a>
          ))}
        </div>
      )}
      {data && !items.length && <p className="dashnote">No {important ? 'high impact ' : ''}stories here in the last 48 hours.</p>}
      {data && data.failed.length > 0 && <p className="dashnote">Not reachable just now: {data.failed.join(', ')}.</p>}
      <p className="dashnote">Headlines from public feeds, kept and sorted by keywords, so expect the odd miss or misfile. “High impact” is a keyword flag, not a measured price effect. Not advice.</p>
    </main>
  );
}
