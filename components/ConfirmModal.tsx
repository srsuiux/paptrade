'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Our own confirm dialog (replaces the browser's window.confirm). Enter confirms, Escape cancels. */
export default function ConfirmModal({ title, body, confirm, danger, phrase, children, onConfirm, onCancel }: { title: string; body: string; confirm: string; danger?: boolean; phrase?: string; children?: ReactNode; onConfirm: () => void; onCancel: () => void }) {
  const [typed, setTyped] = useState('');
  const ok = !phrase || typed.trim().toUpperCase() === phrase.toUpperCase();
  const cancel = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null), onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  useEffect(() => { (phrase ? field.current : cancel.current)?.focus(); }, [phrase]);   // once, when opened: the typed box if there is one, else the safe choice
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancelRef.current(); }
      else if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ' && !(e.target instanceof HTMLInputElement)) e.stopPropagation();   // keep trading shortcuts off
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return createPortal(
    <div className="lmodal cfm" role="alertdialog" aria-modal="true" aria-labelledby="cfmT" aria-describedby="cfmB" onClick={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="lcard cfmcard">
        <div className="cfmico" aria-hidden="true">!</div>
        <h2 id="cfmT">{title}</h2>
        <p id="cfmB">{body}</p>
        {children}
        {phrase && <input ref={field} className="oinput cfmin" value={typed} onChange={e => setTyped(e.target.value)} placeholder={`Type ${phrase} to continue`} aria-label={`Type ${phrase} to confirm`} autoComplete="off" spellCheck={false} onKeyDown={e => { if (e.key === 'Enter' && ok) onConfirm(); }} />}
        <div className="lactions">
          <button ref={cancel} className="lghost" onClick={onCancel}>Cancel</button>
          <button className={'lgo' + (danger ? ' cfmdanger' : '')} disabled={!ok} onClick={onConfirm}>{confirm}</button>
        </div>
      </div>
    </div>, document.body);
}
