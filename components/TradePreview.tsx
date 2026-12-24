import type { Preview } from '@/lib/analyst';
import { fmt } from '@/lib/format';

const W = 200, H = 76;

/** A small picture of a practice trade: recent candles with the entry, stop and target drawn over them. */
export default function TradePreview({ p }: { p: Preview }) {
  const all = [p.sl, p.tp, p.entry, ...p.bars.flatMap(b => [b[1], b[2]])];
  const top = Math.max(...all), bottom = Math.min(...all), span = top - bottom || 1;
  const y = (v: number) => 3 + ((top - v) / span) * (H - 6), step = (W * 0.8) / p.bars.length;
  const zone = (to: number, cls: string) => <rect className={cls} x={0} width={W} y={Math.min(y(p.entry), y(to))} height={Math.abs(y(to) - y(p.entry))} />;
  const level = (v: number, cls: string) => <line className={cls} x1={0} x2={W} y1={y(v)} y2={y(v)} />;
  const name = p.side === 'long' ? 'Long' : 'Short';
  return (
    <figure className="anpv">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${name}: entry ${fmt(p.entry, p.dec)}, stop ${fmt(p.sl, p.dec)}, target ${fmt(p.tp, p.dec)}`}>
        {zone(p.tp, 'zwin')}{zone(p.sl, 'zloss')}
        {p.bars.map(([o, h, l, c], i) => {
          const x = i * step + step / 2;
          return <g key={i} className={c >= o ? 'cup' : 'cdn'}><line x1={x} x2={x} y1={y(h)} y2={y(l)} /><rect x={x - step * 0.3} width={step * 0.6} y={y(Math.max(o, c))} height={Math.max(0.8, Math.abs(y(o) - y(c)))} /></g>;
        })}
        {level(p.entry, 'lentry')}{level(p.tp, 'lwin')}{level(p.sl, 'lloss')}
      </svg>
      <figcaption><b>{name}</b><span>Target {fmt(p.tp, p.dec)}</span><span>Entry {fmt(p.entry, p.dec)}</span><span>Stop {fmt(p.sl, p.dec)}</span></figcaption>
    </figure>
  );
}
