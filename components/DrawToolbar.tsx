'use client';
import type { ReactNode } from 'react';
import { TOOLS, type ToolId } from '@/lib/drawings';
import { useDraw } from '@/lib/hooks';
import type { DrawStore } from '@/lib/drawStore';
import Icon from './Icon';

export default function DrawToolbar({ draw, sym, onSnapshot, children }: { draw: DrawStore; sym: string; onSnapshot: () => void; children?: ReactNode }) {
  useDraw(draw);
  let lastGroup = 0;
  const count = draw.forSym(sym).length;
  return (
    <div id="drawbar">
      {TOOLS.map(t => {
        const sep = t.group !== lastGroup; lastGroup = t.group;
        return (
          <div key={t.id} className="dbwrap">
            {sep && <div className="dbsep" />}
            <button className={'db' + (draw.tool === t.id ? ' on' : '')} title={`${t.label}\n${t.hint}`} onClick={() => draw.setTool(draw.tool === t.id ? 'cursor' : (t.id as ToolId))}><Icon n={t.id} /></button>
          </div>
        );
      })}
      <div className="dbsep" />
      <button className={'db' + (draw.magnet ? ' on' : '')} title="Magnet: snap to candle open / high / low / close" onClick={() => draw.set({ magnet: !draw.magnet })}><Icon n="magnet" /></button>
      <button className={'db' + (draw.stay ? ' on' : '')} title="Stay in drawing mode after each drawing" onClick={() => draw.set({ stay: !draw.stay })}><Icon n="stay" /></button>
      <button className={'db' + (draw.hideAll ? ' on' : '')} title={draw.hideAll ? 'Show all drawings' : 'Hide all drawings'} onClick={() => draw.set({ hideAll: !draw.hideAll })}><Icon n={draw.hideAll ? 'eyeoff' : 'eye'} /></button>
      <button className="db" title="Undo (Ctrl+Z)" disabled={!draw.canUndo} onClick={() => draw.undo()}><Icon n="undo" /></button>
      <button className="db" title="Redo (Ctrl+Shift+Z)" disabled={!draw.canRedo} onClick={() => draw.redo()}><Icon n="redo" /></button>
      <button className="db" title="Remove all drawings on this symbol" disabled={!count} onClick={() => draw.clearSym(sym)}><Icon n="trash" /></button>
      <div className="dbsep" />
      <button className="db" title="Save chart as PNG" onClick={onSnapshot}><Icon n="camera" /></button>
      {children}
    </div>
  );
}
