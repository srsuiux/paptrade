'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cleanName, startSession } from '@/lib/session';

const FEATURES: [string, string, string][] = [
  ['📈', 'Real prices, fake money', 'Crypto is live. Index futures, gold, oil, forex and stocks come from public data, some delayed. You start with $100 of practice money.'],
  ['🎯', 'Trade with a plan', 'Go long or short with leverage, drag your stop loss and take profit on the chart, and see your liquidation price before you commit.'],
  ['🪟', 'Four timeframes at once', 'Watch the same market on 1m, 5m, 15m and 1h side by side, so you see the trend and the entry together.'],
  ['🔔', 'Price alerts with sound', 'Set a level and get a chime when the price reaches it, so you do not have to stare at the screen.'],
  ['📝', 'A trade journal', 'Write a plan before you trade and a review after, with checklists. Notes sit beside the chart.'],
  ['🧭', 'Made to be learned from', 'Every trade is logged. Look back at what you did and why, and what you would change.'],
];

const PURPOSE: [string, string][] = [
  ['Learn by doing, at no cost', 'This is a place to practise opening, sizing and closing trades, so your first mistakes cost nothing.'],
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

export default function Landing() {
  const router = useRouter();
  const [step, setStep] = useState<'home' | 'purpose'>('home');
  const [raw, setRaw] = useState('');
  const [err, setErr] = useState('');
  const [agree, setAgree] = useState(false);
  const form = useRef<HTMLInputElement>(null);
  const name = cleanName(raw);

  const next = () => {
    if (!name) { setErr('Use 2 to 20 letters, numbers, spaces, dots, dashes or underscores.'); form.current?.focus(); return; }
    setErr(''); setStep('purpose');
  };
  const go = () => {
    if (!name || !agree) return;
    startSession(name);
    router.replace('/practice-trade');
  };

  return (
    <div id="landing">
      <header className="lnav">
        <span className="lbrand"><span className="logo">P</span> Practice Trading</span>
        <a href="https://github.com/srsuiux/paptrade" target="_blank" rel="noreferrer">GitHub</a>
      </header>

      <section className="lhero">
        <p className="leyebrow">Futures practice, no real money</p>
        <h1>Practise trading the markets before you risk a dollar.</h1>
        <p className="lsub">Trade crypto, index futures, gold, oil, forex and stocks on a professional-style chart, with $100 of practice money and real market prices.</p>

        <form className="lstart" onSubmit={e => { e.preventDefault(); next(); }}>
          <label htmlFor="uname">Choose a username</label>
          <div className="lrow">
            <input id="uname" ref={form} value={raw} maxLength={20} autoComplete="off" autoFocus placeholder="for example, sam_trades"
              onChange={e => { setRaw(e.target.value); setErr(''); }} aria-invalid={!!err} aria-describedby="uerr" />
            <button type="submit" className="lgo">Start practising →</button>
          </div>
          <p id="uerr" className="lerr" role="alert">{err}</p>
          <p className="lnote">No password and no sign-up. Your name is saved on this device only.</p>
        </form>
      </section>

      <section className="lgrid" aria-label="Features">
        {FEATURES.map(([i, t, d]) => <article key={t}><div className="lico" aria-hidden="true">{i}</div><h3>{t}</h3><p>{d}</p></article>)}
      </section>

      <footer className="lfoot">A learning tool, not financial advice. All money is simulated. Nothing here places a real order.</footer>

      {step === 'purpose' && (
        <div className="lmodal" role="dialog" aria-modal="true" aria-labelledby="ptitle">
          <div className="lcard">
            <h2 id="ptitle">Before you start, {name}</h2>
            <p className="lsub2">Here is what this app is for, and what it is not.</p>
            <h4>What it is for</h4>
            <ul className="lpurpose">{PURPOSE.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}</ul>
            <h4>Please keep in mind</h4>
            <ul className="llimits">{LIMITS.map(l => <li key={l}>{l}</li>)}</ul>
            <label className="lagree"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> I understand this is practice only, and not financial advice.</label>
            <div className="lactions">
              <button className="lghost" onClick={() => { setStep('home'); setAgree(false); }}>Back</button>
              <button className="lgo" disabled={!agree} onClick={go}>Enter the practice screen</button>
            </div>
            <p className="lnote">A short tour of the screen starts when you arrive.</p>
          </div>
        </div>
      )}
    </div>
  );
}
