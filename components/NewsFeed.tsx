'use client';
import { useCallback, useEffect, useState } from 'react';
import { CATEGORIES, type Category, type NewsResult } from '@/lib/news';
import { sentiment, toneOf, WINDOWS } from '@/lib/sentiment';

const ago = (ts: number) => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

export default function NewsFeed() {
  const [data, setData] = useState<NewsResult | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [hours, setHours] = useState<number>(WINDOWS[0]);
  const [cat, setCat] = useState<Category | 'All'>('All');

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/news', { cache: 'no-store' });
      if (!r.ok) throw new Error(`error ${r.status}`);
      setData(await r.json());
    } catch (e) { setError(e instanceof Error ? e.message : 'failed'); }
    setBusy(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const items = data?.items.filter(n => cat === 'All' || n.category === cat) ?? [];
  const mood = data ? sentiment(data.items, data.fetchedAt, hours) : null;
  return <>
    <div className="feedbar">
      <span>{busy ? 'Fetching…' : data ? `Updated ${new Date(data.fetchedAt).toLocaleTimeString()}` : ''}</span>
      <button className="mini" disabled={busy} onClick={() => void load()}>↻ Refresh</button>
    </div>
    {mood && <div className="seg moodwin" role="group" aria-label="News window">{WINDOWS.map(h => <button key={h} className={h === hours ? 'on' : ''} onClick={() => setHours(h)}>Last {h}h</button>)}</div>}
    {mood && (mood.count ? <div className="mood">
      <div className="score"><b className={mood.lean === 'up' ? 'up' : mood.lean === 'down' ? 'dn' : ''}>{mood.lean === 'up' ? '▲ News leans up' : mood.lean === 'down' ? '▼ News leans down' : 'News is mixed'}</b><small>{mood.count} {mood.count === 1 ? 'story' : 'stories'} · last {hours}h</small></div>
      <div className="meter"><i style={{ width: mood.up + '%', background: 'var(--up)' }} /><i style={{ marginLeft: 'auto', width: mood.down + '%', background: 'var(--dn)' }} /></div>
      <div className="moodpc"><span className="up">Up {mood.up}%</span><span>Neutral {mood.flat}%</span><span className="dn">Down {mood.down}%</span></div>
      {mood.count < 5 && <div className="note">Very few stories, so one headline can swing this.</div>}
    </div> : <div className="note">No stories in the last {hours} hours to score.</div>)}
    <select className="feedcat" value={cat} onChange={e => setCat(e.target.value as Category | 'All')} aria-label="News category">
      <option value="All">All categories ({data?.items.length ?? 0})</option>
      {CATEGORIES.map(c => <option key={c} value={c}>{c} ({data?.items.filter(n => n.category === c).length ?? 0})</option>)}
    </select>
    {error && <div className="note dn">Could not load the feed: {error}</div>}
    {data && !items.length && <div className="note">No stories in this category in the last 48 hours.</div>}
    <div className="feed">
      {items.map(n => { const tone = toneOf(n.title), pc = mood?.share.get(n.link); return (
        <a key={n.link} href={n.link} target="_blank" rel="noopener noreferrer">
          <span className="meta"><b>{n.category}</b>{n.high && <em>High impact</em>}<span>{ago(n.ts)}</span></span>
          <span className="ttl">{n.title}</span>
          <span className="src">{n.source}<span className={'tone ' + (tone > 0 ? 'up' : tone < 0 ? 'dn' : '')} title={pc != null ? `Share of the last ${hours} hours' weight` : `Older than ${hours} hours: not counted`}>
            {tone > 0 ? '▲ Up' : tone < 0 ? '▼ Down' : '• Neutral'}{pc != null ? ` · ${pc.toFixed(0)}%` : ''}</span></span>
        </a>
      ); })}
    </div>
    {data && data.failed.length > 0 && <div className="note">Not reachable just now: {data.failed.join(', ')}.</div>}
    <div className="note">Headlines from public feeds, sorted by keywords. “High impact” is a keyword flag, not a measured price effect. Up / Down is a guess from words in the headline. The percentages show how the recent news is weighted, not the chance price will move. Tweets are not included.</div>
  </>;
}
