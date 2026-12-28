'use client';
// The last hour of a market in one-minute steps, as candles or a line. The newest minute moves with the live price.
import { useEffect, useRef, useState } from 'react';
import { fmt } from '@/lib/format';
import { usePersisted } from '@/lib/persist';
import type { Candle } from '@/lib/types';

const H = 220, TOP = 10, BOTTOM = 22, RIGHT = 92, MINUTES = 60;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function HistoryChart({ candles, price, target, dec }: { candles: Candle[]; price: number | null; target: number | null; dec: number }) {
  const [kind, setKind] = usePersisted<'candles' | 'line'>('predict.history', 'candles');
  const [over, setOver] = useState<number | null>(null);
  const [w, setW] = useState(640);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const see = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    see.observe(el); return () => see.disconnect();
  }, []);

  // the hour ending now; a delayed market ends at its latest candle instead
  const minute = Math.floor(Date.now() / 60_000) * 60_000, newest = candles[candles.length - 1];
  const current = !!newest && minute - newest.t < 3 * 60_000;
  const end = current ? minute : newest?.t ?? minute, start = end - (MINUTES - 1) * 60_000;
  const list = candles.filter(c => c.t >= start && c.t <= end).map(c => ({ ...c }));
  if (current && price != null) {
    const last = list[list.length - 1];
    if (last && last.t === minute) { last.c = price; last.h = Math.max(last.h, price); last.l = Math.min(last.l, price); }
    else if (last) list.push({ t: minute, o: last.c, h: Math.max(last.c, price), l: Math.min(last.c, price), c: price, v: 0 });
  }

  const lo = Math.min(...list.map(c => c.l)), hi = Math.max(...list.map(c => c.h));
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 1e-4 || 1, top = hi + pad, span = hi - lo + pad * 2;
  const plot = w - RIGHT, slot = plot / MINUTES;
  const x = (t: number) => ((t - start) / 60_000) * slot + slot / 2;
  const y = (v: number) => TOP + ((top - v) / span) * (H - TOP - BOTTOM);
  const first = list[0], last = list[list.length - 1];
  const change = first && last ? last.c - first.o : 0, colour = change >= 0 ? 'var(--up)' : 'var(--dn)';
  const line = list.map((c, i) => (i ? 'L' : 'M') + x(c.t).toFixed(1) + ' ' + y(c.c).toFixed(1)).join(' ');
  const shown = list.find(c => c.t === over) ?? last;
  const targetSeen = target != null && target <= top && target >= top - span;

  return (
    <section className="tqcard pqhist" aria-label="Price over the last hour">
      <div className="pqhhead">
        <b>Last hour <small>1 minute steps</small></b>
        {first && <span className={change >= 0 ? 'up' : 'dn'}>{change >= 0 ? '▲ +' : '▼ −'}{fmt(Math.abs(change), dec)} ({Math.abs((change / first.o) * 100).toFixed(2)}%)</span>}
        <div className="dchips" role="group" aria-label="Chart style">
          {(['candles', 'line'] as const).map(k => <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'line' ? 'Line' : 'Candles'}</button>)}
        </div>
      </div>
      <p className="pqread">{shown ? <>{clock(shown.t)} · Open {fmt(shown.o, dec)} · High {fmt(shown.h, dec)} · Low {fmt(shown.l, dec)} · Close {fmt(shown.c, dec)}</> : 'Loading the last hour…'}</p>
      <div className="pqchart" ref={box}>
        {!list.length ? <span className="sk" style={{ height: H, width: '100%' }} /> : (
          <svg width={w} height={H} role="img" aria-label={'One-hour ' + kind + ' chart, last price ' + fmt(last.c, dec)}
            onPointerLeave={() => setOver(null)}
            onPointerMove={e => { const at = e.clientX - e.currentTarget.getBoundingClientRect().left; setOver(start + Math.floor(at / slot) * 60_000); }}>
            {[0.2, 0.5, 0.8].map(k => <g key={k}><line x1="0" x2={plot} y1={TOP + k * (H - TOP - BOTTOM)} y2={TOP + k * (H - TOP - BOTTOM)} className="pqedge" /><text x={plot + 8} y={TOP + k * (H - TOP - BOTTOM) + 4} className="pqaxis">{fmt(top - k * span, dec)}</text></g>)}
            {[0, 15, 30, 45, 59].map(m => <text key={m} x={x(start + m * 60_000)} y={H - 6} textAnchor={m === 0 ? 'start' : m === 59 ? 'end' : 'middle'} className="pqaxis">{clock(start + m * 60_000)}</text>)}
            {kind === 'line' ? <>
              <path d={line + ' L' + x(last.t) + ' ' + (H - BOTTOM) + ' L' + x(first.t) + ' ' + (H - BOTTOM) + ' Z'} fill={colour} opacity=".12" />
              <path d={line} fill="none" stroke={colour} strokeWidth="2" strokeLinejoin="round" />
              <circle cx={x(last.t)} cy={y(last.c)} r="4" fill={colour} />
            </> : list.map(c => {
              const fill = c.c >= c.o ? 'var(--up)' : 'var(--dn)';
              return (
                <g key={c.t} stroke={fill} fill={fill}>
                  <line x1={x(c.t)} x2={x(c.t)} y1={y(c.h)} y2={y(c.l)} />
                  <rect x={x(c.t) - slot * 0.34} y={y(Math.max(c.o, c.c))} width={slot * 0.68} height={Math.max(1, Math.abs(y(c.o) - y(c.c)))} stroke="none" />
                </g>
              );
            })}
            {targetSeen && <><line x1="0" x2={plot} y1={y(target)} y2={y(target)} className="pqtarget" strokeDasharray="5 5" /><text x="6" y={y(target) - 6} className="pqword">ROUND TARGET</text></>}
            {over != null && list.some(c => c.t === over) && <line x1={x(over)} x2={x(over)} y1={TOP} y2={H - BOTTOM} className="pqtarget" />}
            <g transform={'translate(' + (plot + 6) + ',' + (y(last.c) - 11) + ')'}><rect width={RIGHT - 8} height="22" rx="7" fill={last.c >= last.o ? 'var(--up)' : 'var(--dn)'} /><text x={(RIGHT - 8) / 2} y="15" textAnchor="middle" className="pqtag">{fmt(last.c, dec)}</text></g>
          </svg>
        )}
      </div>
    </section>
  );
}
