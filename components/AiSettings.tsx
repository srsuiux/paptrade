'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PROVIDERS, bestModel, explain, listModels, loadAi, providerOf, saveAi, type AiConfig, type ProviderId } from '@/lib/llm';

/** Anything in the app can ask for Settings to open. */
export const OPEN_SETTINGS = 'paptrade:settings';
export const openSettings = () => window.dispatchEvent(new Event(OPEN_SETTINGS));
/** Sent after the AI model setup is saved or removed. */
export const AI_CHANGED = 'paptrade:ai-changed';

/** Put once on a screen: opens Settings when asked. */
export function SettingsHost() {
  const [value, setValue] = useState<AiConfig | null>(null);
  const close = useCallback(() => setValue(null), []);
  useEffect(() => {
    const open = () => setValue(loadAi());
    window.addEventListener(OPEN_SETTINGS, open);
    return () => window.removeEventListener(OPEN_SETTINGS, open);
  }, []);
  return value && <SettingsDialog value={value} onSaved={c => { setValue(c); window.dispatchEvent(new Event(AI_CHANGED)); }} onClose={close} />;
}

/** Settings: choose the AI provider and model and give your own key. Nothing is used until it is checked and confirmed. */
function SettingsDialog({ value, onSaved, onClose }: { value: AiConfig; onSaved: (c: AiConfig) => void; onClose: () => void }) {
  const [c, setC] = useState(value);
  const [typed, setTyped] = useState('');        // a new key; a saved one is never put back in the box
  const [models, setModels] = useState<string[]>([]);
  const [checked, setChecked] = useState('');    // the provider and key that passed the check
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const p = providerOf(c.provider), key = typed.trim() || c.key;
  const confirmed = checked === `${c.provider}:${key}` && models.includes(c.model);

  // keys pressed while this is open must not reach the trading shortcuts behind it
  useEffect(() => {
    box.current?.focus();
    const guard = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', guard, true);
    return () => window.removeEventListener('keydown', guard, true);
  }, [onClose]);

  const reset = (next: AiConfig) => { setC(next); setTyped(''); setModels([]); setChecked(''); setNote(''); };
  const check = async () => {
    setBusy(true); setNote(`Checking the key with ${p.label}…`);
    try {
      const list = await listModels({ ...c, key });
      setModels(list); setChecked(list.length ? `${c.provider}:${key}` : '');
      if (list.length && !list.includes(c.model)) setC(x => ({ ...x, model: bestModel(x.provider, list) }));
      setNote(list.length ? 'The key works. Choose a model, then confirm.' : 'The key was accepted but no chat models came back.');
    } catch (e) { setChecked(''); setNote(explain(e)); }
    setBusy(false);
  };
  const confirm = () => {
    if (!confirmed) return;
    const next = { ...c, key };
    saveAi(next); onSaved(next); onClose();
  };
  const remove = () => { const next = { ...c, key: '', remember: false }; saveAi(next); onSaved(next); reset(next); setNote('Key removed from this browser.'); };

  return (
    <div className="setbg" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form ref={box} className="anai" role="dialog" aria-modal="true" aria-label="AI model" tabIndex={-1} autoComplete="off" onSubmit={e => { e.preventDefault(); if (confirmed) confirm(); else if (key) check(); }}>
        <header><h2>AI model</h2><button type="button" aria-label="Close" onClick={onClose}>✕</button></header>
        <b>Used by the trade analyst</b>
        <p className="anhint">Use your own key. It stays in this browser and goes only to {p.label}, never to paptrade’s server. {p.label} bills your account for what you use.</p>
        <label>Provider
          <select value={c.provider} onChange={e => reset(loadAi(e.target.value as ProviderId))}>
            {PROVIDERS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label>API key
          <input type="password" value={typed} autoComplete="off" spellCheck={false} data-1p-ignore onChange={e => { setTyped(e.target.value); setChecked(''); }}
            placeholder={c.key ? `Saved key ending ${c.key.slice(-4)} (type to replace it)` : `Your ${p.label} key`} />
          <a href={p.keys} target="_blank" rel="noopener noreferrer">Where to get a key</a>
        </label>
        <button type="button" disabled={busy || !key} onClick={check}>Check key</button>
        <label>Model
          {models.length > 0
            ? <select value={c.model} onChange={e => setC({ ...c, model: e.target.value })}>{models.map(m => <option key={m} value={m}>{m === bestModel(c.provider, models) ? `${m} (strongest reasoning)` : m}</option>)}</select>
            : <input value={c.model || ''} readOnly placeholder="Check the key to see the models" />}
        </label>
        <small className="anhint">The strongest reasoning model is picked for you. It is slower and costs more per answer; choose a smaller one to save.</small>
        <label className="ancheck"><input type="checkbox" checked={c.remember} onChange={e => setC({ ...c, remember: e.target.checked })} /> Remember the key on this device (leave off on a shared computer)</label>
        {note && <p className="anhint" role="status">{note}</p>}
        <span className="anrow">
          <button type="submit" className="anprimary" disabled={!confirmed}>Confirm and save</button>
          <button type="button" onClick={onClose}>Cancel</button>
          {value.key && <button type="button" onClick={remove}>Remove key</button>}
        </span>
      </form>
    </div>
  );
}
