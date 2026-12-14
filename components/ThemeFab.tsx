'use client';
import { useEffect, useRef, useState } from 'react';
import { setThemePref, useTheme, type ThemePref } from '@/lib/theme';

const OPTIONS: [ThemePref, string][] = [['light', 'Light'], ['black', 'Dark'], ['system', 'System']];

const Icon = ({ k }: { k: ThemePref }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {k === 'light' && <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
    {k === 'black' && <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
    {k === 'system' && <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>}
  </svg>
);

/** Floating appearance button: Light, Dark or System. */
export default function ThemeFab() {
  const { pref } = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div className="tfab" ref={box}>
      {open && (
        <div className="tfabmenu" role="menu" aria-label="Appearance">
          {OPTIONS.map(([k, label]) => (
            <button key={k} role="menuitemradio" aria-checked={pref === k} className={pref === k ? 'on' : ''} onClick={() => { setThemePref(k); setOpen(false); }}>
              <Icon k={k} /> <span>{label}</span>{pref === k && <em aria-hidden="true">✓</em>}
            </button>
          ))}
        </div>
      )}
      <button className="tfabbtn" aria-label="Appearance" aria-haspopup="menu" aria-expanded={open} title="Appearance" onClick={() => setOpen(v => !v)}><Icon k={pref} /></button>
    </div>
  );
}
