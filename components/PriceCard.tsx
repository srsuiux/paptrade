'use client';
import { useRef } from 'react';
import { compact, fmt } from '@/lib/format';
import type { MarketFeed } from '@/lib/market';

/** Live price of the active symbol, at the top of the side panel. */
export default function PriceCard({ feed }: { feed: MarketFeed }) {
  const m = feed.mkt, fs = feed.fs, dec = fs.dec, p = m.price, c = m.chg24;
  const prev = useRef<number | null>(null), colour = useRef('');
  if (p != null && prev.current != null && p !== prev.current) colour.current = p > prev.current ? 'var(--up)' : 'var(--dn)';
  prev.current = p;
  const stats: [string, string][] = [['Mark', fmt(m.mark ?? p, dec)], ['24h High', fmt(m.high24, dec)], ['24h Low', fmt(m.low24, dec)]];
  if (m.funding != null) stats.push(['Funding / 8h', (m.funding * 100).toFixed(4) + '%']);
  if (m.oi != null) stats.push(['Open interest', compact(m.oi)]);
  return (
    <div className="pricecard">
      <div className="cap"><span>{fs.name}</span><span>{fs.cat === 'Crypto' ? fs.sym + '-PERP' : fs.cat}</span></div>
      <div className="row">
        <div className="last" style={{ color: colour.current || undefined }}>{fmt(p, dec)}</div>
        <div className={'chg ' + (c == null ? '' : c >= 0 ? 'up' : 'dn')}>{c == null ? '—' : `${c >= 0 ? '▲ +' : '▼ '}${c.toFixed(2)}% ${fs.cat === 'Crypto' ? '24h' : 'today'}`}</div>
      </div>
      <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {/* only speak up when the prices are not live */}
      {feed.mode !== 'live' && <div className="feedwarn" role="status">{feed.status.text}</div>}
    </div>
  );
}
