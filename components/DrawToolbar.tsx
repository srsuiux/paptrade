'use client';
import type { ComponentType, ReactNode } from 'react';
import { TOOLS, type ToolId } from '@/lib/drawings';
import { useDraw } from '@/lib/hooks';
import type { DrawStore } from '@/lib/drawStore';
import Icon from './Icon';

export default function DrawToolbar({ draw, sym, onSnapshot, children, glyph: G = Icon }: { draw: DrawStore; sym: string; onSnapshot: () => void; children?: ReactNode; glyph?: ComponentType<{ n: string }> }) {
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
            <button className={'db' + (draw.tool === t.id ? ' on' : '')} title={`${t.label}\n${t.hint}`} onClick={() => draw.setTool(draw.tool === t.id ? 'cursor' : (t.id as ToolId))}><G n={t.id} /></button>
          </div>
        );
      })}
      <div className="dbsep" />
      <button className={'db' + (draw.magnet ? ' on' : '')} title="Magnet: snap to candle open / high / low / close" onClick={() => draw.set({ magnet: !draw.magnet })}><G n="magnet" /></button>
      <button className={'db' + (draw.stay ? ' on' : '')} title="Stay in drawing mode after each drawing" onClick={() => draw.set({ stay: !draw.stay })}><G n="stay" /></button>
      <button className={'db' + (draw.hideAll ? ' on' : '')} title={draw.hideAll ? 'Show all drawings' : 'Hide all drawings'} onClick={() => draw.set({ hideAll: !draw.hideAll })}><G n={draw.hideAll ? 'eyeoff' : 'eye'} /></button>
      <button className="db" title="Undo (Ctrl+Z)" disabled={!draw.canUndo} onClick={() => draw.undo()}><G n="undo" /></button>
      <button className="db" title="Redo (Ctrl+Shift+Z)" disabled={!draw.canRedo} onClick={() => draw.redo()}><G n="redo" /></button>
      <button className="db" title="Remove all drawings on this symbol" disabled={!count} onClick={() => draw.clearSym(sym)}><G n="trash" /></button>
      <div className="dbsep" />
      <button className="db" title="Save chart as PNG" onClick={onSnapshot}><G n="camera" /></button>
      {children}
    </div>
  );
}
