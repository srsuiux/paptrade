'use client';
import { PALETTE, type Dash } from '@/lib/drawings';
import { useDraw } from '@/lib/hooks';
import type { DrawStore } from '@/lib/drawStore';
import Icon from './Icon';

/** Floating toolbar for the selected drawing (colour, thickness, style, lock, clone, delete…). */
export default function PropsBar({ draw, onTrade }: { draw: DrawStore; onTrade?: (side: 'long' | 'short', entry: number, tp: number, sl: number) => void }) {
  useDraw(draw);
  const d = draw.get(draw.selected);
  if (!d || draw.tool !== 'cursor') return null;
  const isPos = d.type === 'longpos' || d.type === 'shortpos', noFill = !['rect', 'channel'].includes(d.type);
  return (
    <div id="propsbar" onPointerDown={e => e.stopPropagation()}>
      <b className="pt">{d.type === 'longpos' ? 'Long box' : d.type === 'shortpos' ? 'Short box' : d.type[0].toUpperCase() + d.type.slice(1)}</b>
      {!isPos && <>
        <div className="sw">{PALETTE.map(c => <i key={c} style={{ background: c === '#ffffff' ? 'var(--text)' : c }} className={d.color === c ? 'on' : ''} onClick={() => draw.patch(d.id, { color: c })} />)}
          <input type="color" value={d.color} onChange={e => draw.patch(d.id, { color: e.target.value })} title="Custom colour" /></div>
        <select value={d.width} onChange={e => draw.patch(d.id, { width: +e.target.value })} title="Thickness">{[1, 2, 3, 4].map(w => <option key={w} value={w}>{w}px</option>)}</select>
        {d.type !== 'text' && <select value={d.dash} onChange={e => draw.patch(d.id, { dash: e.target.value as Dash })} title="Line style"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select>}
        {!noFill && <input type="range" min={0} max={0.5} step={0.02} value={d.fill} onChange={e => draw.patch(d.id, { fill: +e.target.value })} title="Fill opacity" />}
      </>}
      {isPos && onTrade && <button className="mini accent" title="Open a practice trade at market using this box's TP and SL"
        onClick={() => onTrade(d.type === 'longpos' ? 'long' : 'short', d.pts[0].p, d.pts[1].p, d.pts[2].p)}>▶ Trade it</button>}
      <button className="ib" title="Duplicate (Ctrl+D)" onClick={() => draw.clone(d.id)}><Icon n="copy" size={15} /></button>
      <button className="ib" title="Bring to front" onClick={() => draw.toFront(d.id)}><Icon n="front" size={15} /></button>
      <button className={'ib' + (d.locked ? ' on' : '')} title={d.locked ? 'Unlock' : 'Lock (cannot be moved)'} onClick={() => draw.patch(d.id, { locked: !d.locked })}><Icon n={d.locked ? 'lock' : 'unlock'} size={15} /></button>
      <button className="ib" title="Hide" onClick={() => draw.patch(d.id, { hidden: true })}><Icon n="eyeoff" size={15} /></button>
      <button className="ib del" title="Delete (Del)" onClick={() => draw.remove(d.id)}><Icon n="trash" size={15} /></button>
    </div>
  );
}
