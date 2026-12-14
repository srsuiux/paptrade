'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cleanName, startSession } from '@/lib/session';

const PURPOSE: [string, string][] = [
  ['Learn by doing, at no cost', 'A place to practise opening, sizing and closing trades, so your first mistakes cost nothing.'],
  ['Build the habit of a plan', 'Decide your entry, stop and target before you click. Write it in Notes. Then check how you did.'],
  ['Understand risk, especially leverage', 'Leverage makes gains and losses bigger. Watch how fast a small move can reach your stop or your liquidation price.'],
];
const LIMITS: string[] = [
  'No real orders are ever placed and no real money is involved.',
  'It is not financial advice. The signals, model and news sentiment are unproven and can be wrong.',
  'Practice is easier than real trading: no nerves, and fills do not slip. A good result here does not promise one with real money.',
  'Some prices are delayed, and if a feed fails the app switches to simulated prices and says so.',
  'Your name, balance, trades and notes stay in this browser. Clearing your browser data removes them.',
];

/** The first-run flow: choose a name, then read what the app is for. The session starts only when the visitor confirms. */
export default function Onboarding({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [raw, setRaw] = useState('');
  const [err, setErr] = useState('');
  const [agree, setAgree] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const name = cleanName(raw);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const next = () => {
    if (!name) { setErr('Use 2 to 20 letters, numbers, spaces, dots, dashes or underscores.'); input.current?.focus(); return; }
    setErr(''); setStep(2);
  };
  const enter = () => {
    if (!name || !agree) return;
    startSession(name);
    router.replace('/practice-trade');
  };

  return (
    <div className="lmodal" role="dialog" aria-modal="true" aria-labelledby="otitle" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lcard">
        <div className="ostep" aria-label={`Step ${step} of 2`}><i className="on" /><i className={step === 2 ? 'on' : ''} /><span>Step {step} of 2</span></div>

        {step === 1 ? (
          <form onSubmit={e => { e.preventDefault(); next(); }}>
            <h2 id="otitle">Choose a username</h2>
            <p className="lsub2">This is how you appear in the app. No password and no sign-up.</p>
            <input id="uname" ref={input} className="oinput" value={raw} maxLength={20} autoComplete="off" placeholder="for example, sam_trades" aria-label="Username"
              onChange={e => { setRaw(e.target.value); setErr(''); }} aria-invalid={!!err} aria-describedby="uerr" />
            <p id="uerr" className="lerr" role="alert">{err}</p>
            <p className="lnote left">Your name is saved on this device only.</p>
            <div className="lactions">
              <button type="button" className="lghost" onClick={onClose}>Cancel</button>
              <button type="submit" className="lgo">Continue</button>
            </div>
          </form>
        ) : (
          <div>
            <h2 id="otitle">Before you start, {name}</h2>
            <p className="lsub2">Here is what this app is for, and what it is not.</p>
            <h4>What it is for</h4>
            <ul className="lpurpose">{PURPOSE.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}</ul>
            <h4>Please keep in mind</h4>
            <ul className="llimits">{LIMITS.map(l => <li key={l}>{l}</li>)}</ul>
            <label className="lagree"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> I understand this is practice only, and not financial advice.</label>
            <div className="lactions">
              <button className="lghost" onClick={() => { setStep(1); setAgree(false); }}>Back</button>
              <button className="lgo" disabled={!agree} onClick={enter}>Enter the practice screen</button>
            </div>
            <p className="lnote">A short tour of the screen starts when you arrive.</p>
          </div>
        )}
      </div>
    </div>
  );
}
