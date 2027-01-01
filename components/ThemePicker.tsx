'use client';
import { useEffect, useRef, useState } from 'react';
import { CHART_THEMES } from '@/lib/chartThemes';

/** Like an editor's theme list: arrows or the pointer preview, Enter or a click keeps, Escape or a click outside goes back. */
export default function ThemePicker({ current, onPreview, onPick, onCancel }: { current: string; onPreview: (k: string) => void; onPick: (k: string) => void; onCancel: () => void }) {
  const [at, setAt] = useState(() => Math.max(0, CHART_THEMES.findIndex(t => t.k === current)));
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { (list.current?.children[at] as HTMLElement | undefined)?.focus(); }, [at]);
  const go = (i: number) => { const n = (i + CHART_THEMES.length) % CHART_THEMES.length; setAt(n); onPreview(CHART_THEMES[n].k); };
  return (
    <div className="pickwrap themewrap" onPointerDown={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="pick" role="dialog" aria-modal="true" aria-label="Colour theme" onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); go(at + (e.key === 'ArrowDown' ? 1 : -1)); }
        else if (e.key === 'Escape') onCancel();
        e.stopPropagation();   // the chart's own shortcuts stay out of it
      }}>
        <div className="pickhead"><b>Colour theme</b><button className="ghost" onClick={onCancel} aria-label="Close">✕</button></div>
        <div className="picklist" ref={list}>
          {CHART_THEMES.map((t, i) => (
            <button key={t.k} className={'themeit' + (i === at ? ' on' : '')} aria-pressed={i === at} onPointerMove={() => { if (i !== at) go(i); }} onClick={() => onPick(t.k)}>
              <span className="sw" style={{ background: t.palette.bg }}><i style={{ background: t.up }} /><i style={{ background: t.dn }} /><i style={{ background: t.palette.accent }} /></span>
              <b>{t.name}</b><small>{t.base === 'light' ? 'Light' : 'Dark'}</small>
            </button>
          ))}
        </div>
        <div className="pickfoot">↑ ↓ to preview · Enter to keep · Esc to go back</div>
      </div>
    </div>
  );
}
