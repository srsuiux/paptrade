'use client';
// One round of a prediction: green while the price is on the Yes side of the target, red while it is on the No
// side, with the two zones named, the current gap called out and each entry pinned where it was made.
import { useEffect, useId, useRef, useState } from 'react';
import { fmt } from '@/lib/format';
import type { Pt } from '@/lib/gameFeed';
import type { Prediction } from '@/lib/types';

const H = 340, TOP = 16, BOTTOM = 26, RIGHT = 92;

export default function RoundChart({ points, target, price, from, start, end, dec, move, entries }: {
  points: Pt[]; target: number | null; price: number | null;
  from: number; start: number; end: number; dec: number; move: number; entries: Prediction[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const id = useId();
  useEffect(() => {
    const el = box.current; if (!el) return;
    const see = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    see.observe(el); return () => see.disconnect();
  }, []);

  const values = [...points.map(p => p.p), ...entries.flatMap(e => (e.price ? [e.price] : [])), ...(target != null ? [target] : []), ...(price != null ? [price] : [])];
  // the target sits in the middle, and the scale fits what has happened, so a small move is still easy to see
  const mid = target ?? values[values.length - 1] ?? 0;
  const half = Math.max(move * 0.6, ...values.map(v => Math.abs(v - mid)), Math.abs(mid) * 1e-5, 1e-9) * 1.25;
  const hi = mid + half, plot = w - RIGHT, floor = H - BOTTOM;
  const x = (t: number) => ((t - from) / (end - from)) * plot;
  const y = (v: number) => TOP + ((hi - v) / (half * 2)) * (floor - TOP);
  const line = points.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.p).toFixed(1)).join(' ');
  const first = points[0], last = points[points.length - 1];
  const at = y(mid);   // the target's height, where green turns to red
  const area = last ? line + ' L' + x(last.t).toFixed(1) + ' ' + at + ' L' + x(first.t).toFixed(1) + ' ' + at + ' Z' : '';
  const above = target == null || price == null ? null : price >= target;
  const colour = above == null ? 'var(--brand)' : above ? 'var(--up)' : 'var(--dn)';
  const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const label = 'Price ' + (price == null ? 'unknown' : fmt(price, dec)) + ', target ' + (target == null ? 'not set' : fmt(target, dec)) + ', ' + entries.length + ' entries';
  const gap = price != null && target != null ? (above ? '▲ +' : '▼ −') + fmt(Math.abs(price - target), dec) : '';

  // two labels at nearly the same price are pushed apart, the higher one up
  const near = target != null && price != null ? Math.max(0, 24 - Math.abs(y(price) - y(target))) / 2 : 0;
  const nudge = near && price! >= target! ? near : -near;
  const tag = (v: number, fill: string, shift: number, big?: boolean) => (
    <g transform={'translate(' + (plot + 6) + ',' + (y(v) - 11 + shift) + ')'}><rect width={RIGHT - 8} height="22" rx="7" fill={fill} /><text x={(RIGHT - 8) / 2} y="15" textAnchor="middle" className={'pqtag' + (big ? ' big' : '')}>{fmt(v, dec)}</text></g>
  );
  // the gap rides just beyond the newest point, on its own side of the line
  const flagX = last ? Math.min(plot - 46, Math.max(46, x(last.t) + 54)) : 0;
  const flagY = last ? Math.min(floor - 14, Math.max(TOP + 14, y(last.p) + (above ? -38 : 38))) : 0;

  return (
    <div className="pqchart" ref={box}>
      {!values.length ? <span className="sk" style={{ height: H, width: '100%' }} /> : (
        <svg width={w} height={H} role="img" aria-label={label}>
          <defs>
            <clipPath id={id + 'u'}><rect x="0" y="0" width={plot} height={at} /></clipPath>
            <clipPath id={id + 'd'}><rect x="0" y={at} width={plot} height={H - at} /></clipPath>
            <linearGradient id={id + 'gu'} x1="0" y1={TOP} x2="0" y2={at} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--up)" stopOpacity=".45" /><stop offset="1" stopColor="var(--up)" stopOpacity=".05" /></linearGradient>
            <linearGradient id={id + 'gd'} x1="0" y1={at} x2="0" y2={floor} gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--dn)" stopOpacity=".05" /><stop offset="1" stopColor="var(--dn)" stopOpacity=".45" /></linearGradient>
          </defs>

          {target != null && <>
            <rect x="0" y={TOP} width={plot} height={at - TOP} className={'pqzone up' + (above ? ' on' : '')} />
            <rect x="0" y={at} width={plot} height={floor - at} className={'pqzone dn' + (above === false ? ' on' : '')} />
            <text x="10" y={TOP + 18} className="pqside up">▲ YES wins up here</text>
            <text x="10" y={floor - 10} className="pqside dn">▼ NO wins down here</text>
          </>}

          {[start, end].map(t => <g key={t}><line x1={x(t)} x2={x(t)} y1={TOP} y2={floor} className="pqedge" /><text x={x(t)} y={H - 8} textAnchor={t === end ? 'end' : 'middle'} className="pqaxis">{t === start ? 'Start ' : 'Ends '}{clock(t)}</text></g>)}

          {last && (target == null ? <path d={line} fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" /> : (['u', 'd'] as const).map(s => (
            <g key={s} clipPath={'url(#' + id + s + ')'}>
              <path d={area} fill={'url(#' + id + 'g' + s + ')'} />
              <path d={line} fill="none" stroke={s === 'u' ? 'var(--up)' : 'var(--dn)'} strokeWidth="2.75" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          )))}

          {target != null && <><line x1="0" x2={plot} y1={at} y2={at} className="pqtarget" /><text x="10" y={at - 7} className="pqword">TARGET</text></>}
          {price != null && <line x1="0" x2={plot} y1={y(price)} y2={y(price)} stroke={colour} className="pqnow" />}
          {entries.map((e, i) => e.price == null ? null : (
            <g key={e.id} transform={'translate(' + x(e.opened) + ',' + y(e.price) + ')'}>
              <line y1="0" y2={floor - y(e.price)} className={'pqdrop ' + e.side} />
              <circle r="10" className={'pqmark ' + e.side} /><text y="4" textAnchor="middle" className="pqtag">{entries.length - i}</text>
              <title>{(e.side === 'yes' ? 'Yes' : 'No') + ' at ' + fmt(e.price, dec) + ', ' + e.cents + '¢, $' + e.stake}</title>
            </g>
          ))}
          {last && <g transform={'translate(' + x(last.t) + ',' + y(last.p) + ')'}><circle r="6" fill={colour} className="pqping" /><circle r="5.5" fill={colour} className="pqdot" /></g>}
          {last && gap && <g transform={'translate(' + flagX + ',' + flagY + ')'}><rect x="-44" y="-12" width="88" height="24" rx="12" fill={colour} /><text y="4.5" textAnchor="middle" className="pqtag big">{gap}</text></g>}
          {target != null && tag(target, 'var(--muted)', nudge)}
          {price != null && tag(price, colour, -nudge, true)}
        </svg>
      )}
      <div className="pqtime" aria-hidden="true"><i style={{ width: Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) + '%', background: colour }} /></div>
    </div>
  );
}
