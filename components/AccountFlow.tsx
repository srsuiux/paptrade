'use client';
// The sign-up and sign-in flow: one question per screen, full screen, Enter to go on.
// New account:  You → Lock → What it is for (try it) → The honest part → Database → Ready
// It also covers the moments the app needs it later: an older name with no account yet, a locked account, an account with no database.
import { ASSET_RE } from '@/lib/popout';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cleanName, endSession, startSession } from '@/lib/session';
import {
  checkPassword, createAccount, getAccount, hasIndexedDb, initDb, legacyDataKeys, listAccounts, markSignedIn, parseBackup, signOutLocal,
  type Backup, type LocalAccount,
} from '@/lib/localdb';
import Logo from './Logo';

export type FlowMode =
  | { kind: 'landing' }                                   // from the start page: sign in, or make a new account
  | { kind: 'legacy'; name: string }                      // used the app before accounts: keep the name, make the account
  | { kind: 'unlock'; acct: LocalAccount }                // signed out on this browser, account has a password
  | { kind: 'setup'; acct: LocalAccount };                // account without a database yet

type Scene = 'pick' | 'name' | 'lock' | 'purpose' | 'promise' | 'database' | 'password' | 'ready';
const NEW_STEPS: Scene[] = ['name', 'lock', 'purpose', 'promise', 'database', 'ready'];
const LABEL: Record<Scene, string> = { pick: 'Sign in', name: 'You', lock: 'Lock', purpose: 'What it is for', promise: 'The honest part', database: 'Database', password: 'Password', ready: 'Ready' };
export const MIN_PASSWORD = 4;

const PROMISES = [
  ['No real money, ever', 'No real orders are placed. Every dollar here is practice money.'],
  ['Not financial advice', 'Signals, the model and news sentiment are unproven and can be wrong.'],
  ['Practice is easier than the real thing', 'No nerves and no slippage here. A good result does not promise one with real money.'],
  ['Prices can lag', 'Some prices are delayed. If a feed fails, the app switches to simulated prices and says so.'],
  ['Your data stays on this device', 'It lives in a database in this browser. Clearing site data deletes it, so download a backup now and then.'],
] as const;

export default function AccountFlow({ mode, onClose, onDone }: {
  mode: FlowMode;
  onClose?: () => void;                     // landing: back to the page
  onDone?: (a: LocalAccount) => void;       // inside the app: open the database
}) {
  const router = useRouter();
  const inApp = mode.kind !== 'landing';

  const [accts, setAccts] = useState<LocalAccount[] | null>(null);
  const [steps, setSteps] = useState<Scene[]>(() =>
    mode.kind === 'legacy' ? ['lock', 'purpose', 'promise', 'database', 'ready']
      : mode.kind === 'unlock' ? ['password']
        : mode.kind === 'setup' ? ['database', 'ready'] : ['name', 'lock', 'purpose', 'promise', 'database', 'ready']);
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const scene = steps[at];

  // what the player has told us
  const [rawName, setRawName] = useState(mode.kind === 'legacy' ? mode.name : '');
  const [lock, setLock] = useState<'none' | 'pw' | null>(null);
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [saved, setSaved] = useState<'' | 'copied' | 'downloaded'>('');
  const [tried, setTried] = useState<boolean[]>([false, false, false]);
  const [ack, setAck] = useState<boolean[]>(PROMISES.map(() => false));
  const [legacy] = useState(() => (typeof window === 'undefined' ? 0 : legacyDataKeys().length));
  const [dbName, setDbName] = useState('');
  const [from, setFrom] = useState<'fresh' | 'local' | 'file'>(legacy ? 'local' : 'fresh');
  const [backup, setBackup] = useState<Backup | null>(null);
  const [who, setWho] = useState<LocalAccount | null>(mode.kind === 'unlock' || mode.kind === 'setup' ? mode.acct : null);
  const [err, setErr] = useState(''), [shake, setShake] = useState(0);
  const [made, setMade] = useState<LocalAccount | null>(null);
  const [work, setWork] = useState<number>(0);          // ready screen: how many of its jobs are done

  const name = mode.kind === 'legacy' ? mode.name : who?.name ?? cleanName(rawName);

  // start page: offer to sign in when this device already has accounts
  useEffect(() => {
    if (mode.kind !== 'landing') return;
    if (!hasIndexedDb()) { setAccts([]); return; }
    listAccounts().then(a => { setAccts(a); if (a.length) setSteps(['pick']); }).catch(() => setAccts([]));
  }, [mode.kind]);
  const [dbTouched, setDbTouched] = useState(false);
  // suggest a database name from the final name (not from half-typed letters); stop once they edit it
  useEffect(() => { if (scene === 'database' && !dbTouched && name) setDbName(`${name}'s trading`); }, [scene, dbTouched, name]);

  const fail = (m: string) => { setErr(m); setShake(s => s + 1); };
  const go = (to: number) => { setErr(''); setDir(to > at ? 1 : -1); setAt(to); };
  const next = () => go(at + 1);
  const back = () => { if (at > 0) go(at - 1); else if (steps[0] !== 'pick' && accts?.length && mode.kind === 'landing') { setSteps(['pick']); setAt(0); setDir(-1); } else onClose?.(); };

  /* password helpers: generate, copy, download (all on this device, nothing is sent anywhere) */
  const generate = () => { const p = makePassword(); setPw(p); setPw2(p); setShowPw(true); setSaved(''); setErr(''); };
  const copyPw = async () => { try { await navigator.clipboard.writeText(pw); setSaved('copied'); } catch { setErr('Copy is blocked here. Use Download instead.'); } };
  const downloadPw = () => {
    const acct = name ?? 'account', when = new Date().toLocaleString();
    const text = ['paptrade: local account password', '', `Account:  ${acct}`, `Password: ${pw}`, `Site:     ${location.origin}`, `Saved:    ${when}`, '',
      'This password only unlocks paptrade in this browser. It cannot be reset,', 'so keep this file somewhere safe or move it into a password manager.', ''].join('\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = `paptrade-password-${acct.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account'}.txt`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSaved('downloaded');
  };
  const pwErr = lock !== 'pw' ? '' : pw.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters.` : pw !== pw2 ? 'The two passwords are different.' : '';

  /** The main button on each scene. */
  const proceed = async () => {
    if (scene === 'name') {
      if (!name) return fail('2 to 20 letters, numbers, spaces, dots, dashes or underscores.');
      if (await getAccount(name).catch(() => null)) return fail(`“${name}” already has an account here. Sign in instead.`);
      return next();
    }
    if (scene === 'lock') { if (!lock) return fail('Pick one.'); if (pwErr) return fail(pwErr); return next(); }
    if (scene === 'promise' && !ack.every(Boolean)) return fail(`Tap each one first: ${ack.filter(Boolean).length} of ${PROMISES.length} done.`);
    if (scene === 'purpose' || scene === 'promise') return next();
    if (scene === 'database') {
      const n = dbName.trim().replace(/\s+/g, ' ');
      if (n.length < 2 || n.length > 40) return fail('2 to 40 characters.');
      if (from === 'file' && !backup) return fail('Choose a backup file first.');
      return next();
    }
    if (scene === 'password' && who) {
      if (!(await checkPassword(who, pw))) { setPw(''); return fail('That is not the password.'); }
      return signedIn(who);
    }
    if (scene === 'ready' && made) return finish(made);
  };

  /** An existing account is in: open it, or ask for a database first. */
  const signedIn = async (a: LocalAccount) => {
    await markSignedIn(a);
    if (!a.db) { setWho(a); setSteps(['database', 'ready']); setAt(0); setDir(1); return; }
    finish(a);
  };
  const finish = (a: LocalAccount) => {
    if (onDone) { onDone(a); return; }
    startSession(a.name);
    // someone who arrived from a shared link goes on to that asset
    const asset = new URLSearchParams(window.location.search).get('asset');
    router.replace(asset && ASSET_RE.test(asset) ? `/practice-trade/${asset.toLowerCase()}` : '/practice-trade');
  };

  // the ready screen does the work, one visible job at a time
  const ran = useRef(false);
  useEffect(() => {
    if (scene !== 'ready' || ran.current) return;
    ran.current = true;
    (async () => {
      try {
        const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
        let a = who;
        if (!a) { a = await createAccount(name!, lock === 'pw' ? pw : ''); }
        await markSignedIn(a); setWork(1); await wait(450);
        a = await initDb(a, dbName.trim().replace(/\s+/g, ' '), { keepLocal: from === 'local', backup: from === 'file' ? backup : null });
        await markSignedIn(a); setWork(2); await wait(450);
        setWork(3); setMade(a);
      } catch (e) { ran.current = false; fail((e as Error).message || 'Something went wrong.'); }
    })();
  }, [scene, who, name, lock, pw, dbName, from, backup]);

  // keyboard: Enter goes on, Escape goes back
  const proceedRef = useRef(proceed); proceedRef.current = proceed;
  const backRef = useRef(back); backRef.current = back;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLElement && e.target.closest('.af-back, .af-person, .af-x, .af-tool, .af-eye'))) { e.preventDefault(); void proceedRef.current(); }
      else if (e.key === 'Escape') { e.preventDefault(); backRef.current(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  const leaveApp = async () => { await signOutLocal(); endSession(); window.location.replace('/'); };

  const canGo = scene === 'name' ? !!name
    : scene === 'lock' ? !!lock && !pwErr
      : scene === 'promise' ? ack.every(Boolean)
        : scene === 'password' ? !!pw
          : scene === 'ready' ? !!made
            : scene === 'pick' ? false : true;
  const cta = scene === 'promise' ? (ack.every(Boolean) ? 'I understand' : `Tap each one · ${ack.filter(Boolean).length}/${PROMISES.length}`)
    : scene === 'database' ? 'Create my database'
      : scene === 'password' ? 'Sign in'
        : scene === 'ready' ? (made ? 'Enter the practice screen' : 'Setting up…')
          : scene === 'purpose' && !tried.every(Boolean) ? 'Continue' : 'Continue';
  const showSteps = steps.length > 1;

  if (accts === null && mode.kind === 'landing') return <div className="af"><div className="af-load" /></div>;

  return (
    <div className="af" role="dialog" aria-modal="true" aria-label={LABEL[scene]}>
      <header className="af-top">
        <span className="af-brand"><Logo size={20} /> paptrade</span>
        {showSteps && (
          <ol className="af-steps" aria-label={`Step ${at + 1} of ${steps.length}`}>
            {steps.map((s, i) => <li key={s} className={i < at || (s === 'ready' && made) ? 'done' : i === at ? 'on' : ''}><i /><span>{LABEL[s]}</span></li>)}
          </ol>
        )}
        {!showSteps && <span />}
        {scene === 'ready' ? <span /> : inApp ? <button className="af-x" onClick={leaveApp}>Sign out</button>
          : <button className="af-x" onClick={onClose} aria-label="Close">Close ✕</button>}
      </header>

      <main className="af-stage">
        <div key={scene + at} className={'af-scene ' + (dir > 0 ? 'fwd' : 'bwd')}>
          {scene === 'pick' && accts && (
            <>
              <h1 className="af-hello">
                <span className="af-greet"><TimeGlyph />{greeting()}</span>
                <span className="af-ask">Who is practising?</span>
              </h1>
              <p className="af-sub">{accts.length === 1 ? 'One account on this device.' : `${accts.length} accounts on this device.`} Pick yours to carry on.</p>
              <ul className="af-list" role="list">
                {accts.map((a, i) => (
                  <li key={a.id}>
                    <button className="af-row" onClick={() => { setWho(a); setErr(''); setPw(''); if (a.hash) { setSteps(['password']); setAt(0); setDir(1); } else void signedIn(a); }}>
                      <Avatar name={a.name} />
                      <span className="af-rowtxt">
                        <b>{a.name}{i === 0 && accts.length > 1 && <i className="af-tag">Last used</i>}</b>
                        <small>{a.dbName ?? 'No database yet'} · {ago(a.last)}</small>
                      </span>
                      <span className={'af-lock' + (a.hash ? '' : ' open')} title={a.hash ? 'Asks for a password' : 'Opens with one tap'}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="4" y="11" width="16" height="10" rx="2.5" />{a.hash ? <path d="M8 11V8a4 4 0 0 1 8 0v3" /> : <path d="M8 11V8a4 4 0 0 1 7.5-1.9" />}
                        </svg>
                        {a.hash ? 'Password' : 'No password'}
                      </span>
                      <svg className="af-go-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                    </button>
                  </li>
                ))}
                <li>
                  <button className="af-row add" onClick={() => { setWho(null); setRawName(''); setSteps(NEW_STEPS); setAt(0); setDir(1); }}>
                    <span className="af-av plus" aria-hidden="true">+</span>
                    <span className="af-rowtxt"><b>New account</b><small>Its own database, ready in a minute</small></span>
                    <svg className="af-go-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                  </button>
                </li>
              </ul>
              <p className="af-devnote"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg> Saved on this device only. No server, no email.</p>
            </>
          )}

          {scene === 'name' && (
            <>
              <Eyebrow>Let’s set you up</Eyebrow>
              <h1>First, what should we call you?</h1>
              <div className="af-namewrap">
                <Avatar name={name || rawName || '?'} big live={!!name} />
                <input className="af-big" autoFocus value={rawName} maxLength={20} placeholder="Your name" aria-label="Your name" autoComplete="off" spellCheck={false}
                  onChange={e => { setRawName(e.target.value); setErr(''); }} />
              </div>
              <p className="af-sub">{name ? <>Nice to meet you, <b>{name}</b>.</> : 'Only on this device. No email, no sign-up form.'}</p>
            </>
          )}

          {scene === 'lock' && (
            <>
              <Eyebrow>{mode.kind === 'legacy' ? `Welcome back, ${name}` : `Hi ${name}`}</Eyebrow>
              <h1>{mode.kind === 'legacy' ? 'paptrade now saves to a database on your device. Lock your account?' : 'Lock your account with a password?'}</h1>
              <div className="af-choices two">
                <Choice on={lock === 'none'} onClick={() => { setLock('none'); setErr(''); }} icon="↗" title="No password" text="Open it with one tap. Fine on your own device." />
                <Choice on={lock === 'pw'} onClick={() => { setLock('pw'); setErr(''); }} icon="🔒" title="Add a password" text="Asked when you sign in. Good on a shared computer." />
              </div>
              {lock === 'pw' && (
                <form className="af-pw" onSubmit={e => { e.preventDefault(); void proceed(); }} autoComplete="on">
                  {/* lets the browser's password manager offer to save the name and password together */}
                  <input type="text" name="username" autoComplete="username" value={name ?? ''} readOnly hidden />
                  <div className="af-inrow">
                    <input type={showPw ? 'text' : 'password'} name="new-password" className="af-in af-pwin" autoFocus value={pw} spellCheck={false}
                      onChange={e => { setPw(e.target.value); setErr(''); setSaved(''); }} placeholder="Password" aria-label="Password" autoComplete="new-password" />
                    <button type="button" className="af-eye" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw}>{showPw ? 'Hide' : 'Show'}</button>
                  </div>
                  <Strength pw={pw} />
                  <div className="af-inrow">
                    <input type={showPw ? 'text' : 'password'} name="confirm-password" className="af-in" value={pw2} spellCheck={false}
                      onChange={e => { setPw2(e.target.value); setErr(''); }} placeholder="Type it again" aria-label="Confirm password" autoComplete="new-password" />
                    {pw2 && <span className={'af-match ' + (pw === pw2 ? 'ok' : 'no')}>{pw === pw2 ? '✓ Matches' : 'Not the same'}</span>}
                  </div>
                  <div className="af-pwtools">
                    <button type="button" className="af-tool" onClick={generate}><Glyph k="dice" /> Generate a strong one</button>
                    <button type="button" className="af-tool" disabled={!pw} onClick={() => void copyPw()}><Glyph k="copy" /> {saved === 'copied' ? 'Copied' : 'Copy'}</button>
                    <button type="button" className="af-tool" disabled={!pw || pw !== pw2} onClick={downloadPw}><Glyph k="down" /> {saved === 'downloaded' ? 'Saved' : 'Download'}</button>
                  </div>
                  <p className={'af-saved' + (saved ? ' on' : '')} aria-live="polite">
                    {saved === 'downloaded' ? '✓ Saved as a text file in your downloads. Keep it somewhere safe, or move it into a password manager.'
                      : saved === 'copied' ? '✓ Copied. Paste it into your password manager or notes.'
                        : 'It cannot be reset, so save it before you continue: download it, copy it, or let your browser remember it.'}
                  </p>
                  <p className="af-fine">It keeps others on this device from signing in through the app. It does not encrypt your data.</p>
                </form>
              )}
            </>
          )}

          {scene === 'purpose' && <Purpose tried={tried} setTried={setTried} />}

          {scene === 'promise' && (
            <>
              <Eyebrow>The honest part</Eyebrow>
              <h1>Tap each one to say you’ve got it.</h1>
              <div className="af-acks">
                {PROMISES.map(([t, d], i) => (
                  <button key={t} className={'af-ack' + (ack[i] ? ' on' : '')} aria-pressed={ack[i]} onClick={() => setAck(a => a.map((v, j) => (j === i ? !v : v)))}>
                    <span className="af-tick">{ack[i] ? '✓' : i + 1}</span>
                    <span><b>{t}</b><small>{d}</small></span>
                  </button>
                ))}
              </div>
            </>
          )}

          {scene === 'database' && (
            <>
              <Eyebrow>Your database</Eyebrow>
              <h1>Name the place your progress lives.</h1>
              <div className="af-dbgrid">
                <div>
                  <input className="af-big sm" autoFocus value={dbName} maxLength={40} onChange={e => { setDbName(e.target.value); setDbTouched(true); setErr(''); }} aria-label="Database name" spellCheck={false} />
                  <div className="af-from">
                    {legacy > 0 && <Chip on={from === 'local'} onClick={() => setFrom('local')}>Bring my {legacy} saved items</Chip>}
                    <Chip on={from === 'fresh'} onClick={() => setFrom('fresh')}>Start empty</Chip>
                    <Chip on={from === 'file'} onClick={() => setFrom('file')}>Restore a backup</Chip>
                  </div>
                  {from === 'file' && (
                    <label className="af-file">
                      <input type="file" accept="application/json,.json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { setBackup(parseBackup(await f.text())); setErr(''); } catch (x) { setBackup(null); fail((x as Error).message); } }} />
                      {backup ? `✓ “${backup.name}”, ${Object.keys(backup.data).length} items` : 'Choose a .json backup file'}
                    </label>
                  )}
                  {legacy > 0 && from === 'fresh' && <p className="af-fine warn">The data already in this browser will be removed.</p>}
                </div>
                <DbCard name={dbName.trim() || 'Untitled'} owner={name ?? ''} items={from === 'local' ? legacy : from === 'file' ? (backup ? Object.keys(backup.data).length : 0) : 0} />
              </div>
            </>
          )}

          {scene === 'password' && who && (
            <>
              <Eyebrow>{who.dbName ?? 'Locked'}</Eyebrow>
              <div className="af-namewrap"><Avatar name={who.name} big live /><h1 className="af-h-inline">Hi {who.name}, your password?</h1></div>
              <input key={shake} type="password" className={'af-big sm' + (err ? ' bad' : '')} autoFocus value={pw} onChange={e => { setPw(e.target.value); setErr(''); }} placeholder="Password" aria-label="Password" autoComplete="current-password" />
              {mode.kind === 'landing' && <button className="af-link" onClick={() => { setSteps(['pick']); setAt(0); setDir(-1); setPw(''); }}>← Not {who.name}?</button>}
            </>
          )}

          {scene === 'ready' && (
            <div className="af-ready">
              <div className={'af-orb' + (made ? ' done' : '')}>{made ? '✓' : <i />}</div>
              <h1>{made ? `You’re all set, ${made.name}.` : 'Setting things up…'}</h1>
              <ul className="af-jobs">
                {[`Your account, ${name}`, `Database “${dbName.trim()}”`, 'Saved on this device'].map((t, i) => (
                  <li key={t} className={work > i ? 'ok' : work === i ? 'run' : ''}><span />{t}</li>
                ))}
              </ul>
              {made && <p className="af-sub">A one-minute tour starts when you arrive. Back up your database any time from Settings.</p>}
            </div>
          )}

          <p key={'e' + shake} className={'af-err' + (err ? ' on' : '')} role="alert">{err}</p>
        </div>
      </main>

      {scene !== 'pick' && (
        <footer className="af-foot">
          {(at > 0 || mode.kind === 'landing') && scene !== 'ready'
            ? <button className="af-back" onClick={back}>← Back</button> : <span />}
          <div className="af-foot-r">
            {scene === 'purpose' && !tried.every(Boolean) && <span className="af-hint">Try each card, or just continue</span>}
            <button className={'af-go' + (canGo ? '' : ' dim')} disabled={scene === 'ready' && !made} onClick={() => void proceed()}>
              {cta}{canGo && <kbd>Enter ↵</kbd>}
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}

/* ---------- pieces ---------- */

const Eyebrow = ({ children }: { children: React.ReactNode }) => <span className="af-eyebrow">{children}</span>;

/** "Good evening" and friends, from the device clock. */
function greeting(): string { const h = new Date().getHours(); return h < 5 ? 'Late night session' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }
function TimeGlyph() {
  const night = (() => { const h = new Date().getHours(); return h < 5 || h >= 18; })();
  return (
    <svg className="af-tg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {night ? <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /> : <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>}
    </svg>
  );
}
/** "just now", "5 min ago", "2 days ago" */
function ago(t: number): string {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 2) return 'opened just now'; if (m < 60) return `opened ${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `opened ${h} h ago`;
  const d = Math.round(h / 24); return d < 31 ? `opened ${d} day${d > 1 ? 's' : ''} ago` : 'opened a while ago';
}

function Avatar({ name, big, live }: { name: string; big?: boolean; live?: boolean }) {
  const hue = useMemo(() => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7), [name]);
  return <span className={'af-av' + (big ? ' big' : '') + (live ? ' live' : '')} style={{ ['--h' as string]: hue }}>{name.trim().slice(0, 1).toUpperCase() || '?'}</span>;
}

function Choice({ on, onClick, icon, title, text }: { on: boolean; onClick: () => void; icon: string; title: string; text: string }) {
  return (
    <button className={'af-choice' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>
      <span className="af-ci">{icon}</span><b>{title}</b><small>{text}</small><span className="af-radio" />
    </button>
  );
}
const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) =>
  <button className={'af-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>{children}</button>;

/** A strong, readable password: 4 groups of 4 from an alphabet without look-alikes (0/O, 1/l/I), e.g. "Kp7m-x4Qz-…". */
function makePassword(): string {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = new Uint32Array(16); crypto.getRandomValues(r);
  const ch = Array.from(r, v => abc[v % abc.length]);
  return [0, 4, 8, 12].map(i => ch.slice(i, i + 4).join('')).join('-');
}
function Glyph({ k }: { k: 'dice' | 'copy' | 'down' }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {k === 'dice' && <><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8.5" cy="8.5" r="1" fill="currentColor" /><circle cx="15.5" cy="15.5" r="1" fill="currentColor" /><circle cx="15.5" cy="8.5" r="1" fill="currentColor" /><circle cx="8.5" cy="15.5" r="1" fill="currentColor" /></>}
      {k === 'copy' && <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>}
      {k === 'down' && <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />}
    </svg>
  );
}

function Strength({ pw }: { pw: string }) {
  const score = !pw ? 0 : Math.min(4, (pw.length >= MIN_PASSWORD ? 1 : 0) + (pw.length >= 8 ? 1 : 0) + (/[A-Z]/.test(pw) && /[a-z]/.test(pw) ? 1 : 0) + (/\d|[^\w]/.test(pw) ? 1 : 0));
  return (
    <div className="af-strength" aria-label={`Password strength ${score} of 4`}>
      {[1, 2, 3, 4].map(i => <i key={i} className={i <= score ? 's' + score : ''} />)}
      <span>{pw ? ['Too short', 'Weak', 'Okay', 'Good', 'Strong'][score] : ''}</span>
    </div>
  );
}

function DbCard({ name, owner, items }: { name: string; owner: string; items: number }) {
  return (
    <div className="af-dbcard" aria-label="Preview of your database">
      <div className="af-dbicon"><i /><i /><i /></div>
      <b>{name}</b>
      <small>{owner ? `${owner} · ` : ''}on this device</small>
      <dl>
        <div><dt>Items</dt><dd>{items}</dd></div>
        <div><dt>Server</dt><dd>None</dd></div>
        <div><dt>Backup</dt><dd>.json</dd></div>
      </dl>
    </div>
  );
}

/* ---------- "what it is for": three things to try ---------- */

function Purpose({ tried, setTried }: { tried: boolean[]; setTried: (f: (t: boolean[]) => boolean[]) => void }) {
  const [card, setCard] = useState(0);
  const mark = (i: number) => setTried(t => t.map((v, j) => (j === i ? true : v)));
  const titles = ['Learn by doing, at no cost', 'Plan before you click', 'Respect leverage'];
  return (
    <>
      <span className="af-eyebrow">What paptrade is for · try it</span>
      <h1>{titles[card]}</h1>
      <div className="af-tabs" role="tablist">
        {titles.map((t, i) => <button key={t} role="tab" aria-selected={card === i} className={(card === i ? 'on' : '') + (tried[i] ? ' tried' : '')} onClick={() => setCard(i)}>{tried[i] ? '✓ ' : ''}{i + 1}</button>)}
      </div>
      <div className="af-demo">
        {card === 0 && <DemoTrade onTry={() => mark(0)} />}
        {card === 1 && <DemoPlan onTry={() => mark(1)} />}
        {card === 2 && <DemoLeverage onTry={() => mark(2)} />}
      </div>
      {tried[card] && card < 2 && <button className="af-link" onClick={() => setCard(card + 1)}>Next: {titles[card + 1]} →</button>}
    </>
  );
}

/* ---------- a live-forming candlestick chart: history, volume, price axis, one dramatic move ---------- */
type Bar = { o: number; h: number; l: number; c: number; v: number; path: number[] };
const HIST = 32, FUT = 14, STEPS = 6, LEAD = 5, SLOTS = LEAD + HIST + FUT + 2;   // LEAD: empty room on the left for the entry label
const GW = 600, GH = 272, PX = 6, PW = 520, TOP = 10, PH = 186, VOL_TOP = 208, VOL_H = 54;

function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function buildMarket(seed: number) {
  const rnd = mulberry(seed);
  // history: a drifting random walk, shifted so it ends at exactly $100 (your entry)
  let p = 100, drift = 0; const raw: Bar[] = [];
  for (let i = 0; i < HIST; i++) {
    if (i % 8 === 0) drift = (rnd() - 0.5) * 0.4;
    const o = p, c = o + drift + (rnd() - 0.5) * 1.7;
    raw.push({ o, c, h: Math.max(o, c) + rnd() * 0.55, l: Math.min(o, c) - rnd() * 0.55, v: 30 + rnd() * 40 + Math.abs(c - o) * 22, path: [] }); p = c;
  }
  const shift = 100 - raw[HIST - 1].c;
  const hist = raw.map(b => ({ ...b, o: b.o + shift, h: b.h + shift, l: b.l + shift, c: b.c + shift }));
  // the future: one hard trend, with a violent candle on the way
  const dir = rnd() < 0.5 ? 1 : -1, move = dir * Math.round((7 + rnd() * 2.5) * 10) / 10, kick = 3 + Math.floor(rnd() * 4);
  const raws = Array.from({ length: FUT }, (_, i) => 100 + (move * (i + 1)) / FUT + (rnd() - 0.5) * 2 + (i >= kick ? dir * 2.4 : 0));
  const fix = move - (raws[FUT - 1] - 100), cl = (i: number) => raws[i] + (fix * (i + 1)) / FUT;
  const fut: Bar[] = raws.map((_, i) => {
    const o = i ? cl(i - 1) : 100, c = cl(i), big = i === kick, wob = big ? 1.1 : 0.55;
    const path = Array.from({ length: STEPS + 1 }, (_, k) => (k === 0 ? o : k === STEPS ? c : o + ((c - o) * k) / STEPS + (rnd() - 0.5) * 2 * wob));
    return { o, c, h: Math.max(...path) + rnd() * 0.35, l: Math.min(...path) - rnd() * 0.35, v: (big ? 150 : 55) + rnd() * 50 + Math.abs(c - o) * 25, path };
  });
  const dev = Math.max(...hist.map(b => Math.max(Math.abs(b.h - 100), Math.abs(b.l - 100))));
  return { hist, fut, move, R: Math.max(12, dev * 1.12) };   // the scale depends on history only, so it never hints at the direction
}
const money = (n: number) => (n < 0 ? '−' : '+') + '$' + Math.abs(n).toFixed(2);

function DemoTrade({ onTry }: { onTry: () => void }) {
  const [seed, setSeed] = useState(() => (Math.random() * 2147483647) | 0);
  const m = useMemo(() => buildMarket(seed), [seed]);
  const [side, setSide] = useState<'long' | 'short' | null>(null);
  const [t, setT] = useState(0);
  const T = FUT * STEPS, done = !!side && t >= T;
  useEffect(() => {
    if (!side || t >= T) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setT(T); return; }
    const id = setTimeout(() => setT(x => x + 1), 62);
    return () => clearTimeout(id);
  }, [side, t, T]);

  const slot = PW / SLOTS, cw = slot * 0.6, X = (i: number) => PX + (i + LEAD) * slot + slot / 2;
  const bar = Math.min(FUT - 1, Math.floor(t / STEPS)), k = t % STEPS;
  const full = !side ? 0 : done ? FUT : bar;
  const forming: Bar | null = side && !done ? (() => { const f = m.fut[bar], sl = f.path.slice(0, k + 1); return { o: f.o, c: sl[k], h: Math.max(...sl), l: Math.min(...sl), v: (f.v * (k + 1)) / (STEPS + 1), path: [] }; })() : null;
  const price = !side ? 100 : done ? m.fut[FUT - 1].c : m.fut[bar].path[k];
  const pnl = side === 'long' ? price - 100 : side === 'short' ? 100 - price : 0;
  const tone = !side ? '' : pnl >= 0 ? 'win' : 'loss';
  const drawn: { b: Bar; i: number }[] = [...m.hist.map((b, i) => ({ b, i })), ...m.fut.slice(0, full).map((b, i) => ({ b, i: HIST + i })), ...(forming ? [{ b: forming, i: HIST + bar }] : [])];
  // like a real chart, the price axis fits what is on screen: tight on the history, then it zooms out as the breakout prints
  const seen = drawn.map(d => d.b), lowest = Math.min(100, ...seen.map(b => b.l)), highest = Math.max(100, ...seen.map(b => b.h));
  const span = Math.max(6, highest - lowest), lo = lowest - span * 0.14, hi = highest + span * 0.14;
  const Y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * PH;
  const stepPx = [0.5, 1, 2, 5, 10].find(x => (hi - lo) / x <= 6) ?? 10;
  const ticks: number[] = []; for (let v = Math.ceil(lo / stepPx) * stepPx; v <= hi; v += stepPx) ticks.push(v);
  const vmax = Math.max(...m.hist.map(b => b.v), ...m.fut.map(b => b.v));
  const tagY = Math.min(TOP + PH - 8, Math.max(TOP + 8, Y(price)));
  const final = m.fut[FUT - 1].c;

  const pick = (sd: 'long' | 'short') => { setSide(sd); setT(0); onTry(); };
  const again = () => { setSide(null); setT(0); setSeed((Math.random() * 2147483647) | 0); };

  return (
    <div className="af-d1">
      <p>{!side ? <>You can enter at <b>$100</b>. The market is live. Which way does it break?</> : done ? <>It closed at <b>${final.toFixed(2)}</b>.</> : <>Your <b>{side}</b> is open. Watch it play out.</>}</p>
      <div className={'af-chartbox ' + tone + (done ? ' done' : '')} style={{ ['--g' as string]: Math.min(1, Math.abs(pnl) / 8) }}>
        <div className="af-ticker">
          <div><small>Practice market{side && !done && <i className="af-livedot" />}</small><b>${price.toFixed(2)}</b></div>
          <div className="r"><small>{side ? `Your ${side}` : 'Your P&L'}</small><b className={'pnl ' + tone} key={done ? 'd' : 'l'}>{side ? money(pnl) : '$0.00'}<em>{side ? ` ${pnl >= 0 ? '+' : '−'}${Math.abs(pnl).toFixed(1)}%` : ''}</em></b></div>
        </div>
        <svg viewBox={`0 0 ${GW} ${GH}`} className="af-cs" role="img" aria-label="A live candlestick chart of a practice market">
          {ticks.map(v => <g key={v}><line x1={PX} x2={PX + PW} y1={Y(v)} y2={Y(v)} className="af-grid" /><text x={PX + PW + 10} y={Y(v) + 3} className="af-ax">{v.toFixed(stepPx < 1 ? 1 : 0)}</text></g>)}
          <line x1={X(HIST - 1) + slot / 2} x2={X(HIST - 1) + slot / 2} y1={TOP} y2={VOL_TOP + VOL_H} className="af-vnow" />
          {drawn.map(({ b, i }) => (
            <g key={i} className={b.c >= b.o ? 'u' : 'd'}>
              <rect x={X(i) - cw / 2} y={VOL_TOP + VOL_H - (b.v / vmax) * VOL_H} width={cw} height={(b.v / vmax) * VOL_H} className="af-vol" />
              <line x1={X(i)} x2={X(i)} y1={Y(b.h)} y2={Y(b.l)} className="af-wick" />
              <rect x={X(i) - cw / 2} y={Y(Math.max(b.o, b.c))} width={cw} height={Math.max(1.4, Math.abs(Y(b.o) - Y(b.c)))} className="af-body" />
            </g>
          ))}
          <line x1={PX} x2={PX + PW} y1={Y(100)} y2={Y(100)} className="af-entry" />
          <g transform={`translate(${PX + 2},${Y(100) - 7.5})`}><rect width="46" height="15" rx="3" className={'af-etag ' + (side === 'long' ? 'u' : side === 'short' ? 'd' : '')} /><text x="23" y="10.5" textAnchor="middle" className="af-etxt">{side ? (side === 'long' ? 'LONG ▲' : 'SHORT ▼') : 'ENTRY'}</text></g>
          <g transform={`translate(${PX + PW + 3},${tagY - 8})`}><rect width="64" height="16" rx="3" className={'af-ptag ' + (!side ? '' : price >= 100 ? 'u' : 'd')} /><text x="32" y="11.5" textAnchor="middle" className="af-ptxt">{price.toFixed(2)}</text></g>
        </svg>
      </div>
      {!side ? (
        <div className="af-ls">
          <button className="up" onClick={() => pick('long')}>▲ Long <small>it goes up</small></button>
          <button className="dn" onClick={() => pick('short')}>▼ Short <small>it goes down</small></button>
        </div>
      ) : done ? (
        <div className="af-result">
          <p className="af-out"><b className={pnl >= 0 ? 'up' : 'dn'}>{money(pnl)}</b> on your {side} in practice money. {pnl >= 0 ? 'Nice, and it cost nothing to learn.' : 'A loss that cost nothing. That is the point.'}</p>
          <button className="af-tool" onClick={again}>↻ Try another market</button>
        </div>
      ) : <p className="af-out muted">Candles are forming live…</p>}
    </div>
  );
}

function DemoPlan({ onTry }: { onTry: () => void }) {
  const [stop, setStop] = useState(false), [target, setTarget] = useState(false);
  const told = useRef(false);
  useEffect(() => { if (stop && target && !told.current) { told.current = true; onTry(); } }, [stop, target, onTry]);
  return (
    <div className="af-d2">
      <p>Before you buy at <b>$100</b>, decide where you are wrong and where you take profit.</p>
      <div className="af-ladder">
        <button className={'tgt' + (target ? ' on' : '')} onClick={() => setTarget(v => !v)}><span>Target</span><b>$110</b><em>{target ? '✓ set' : 'tap to set'}</em></button>
        <div className="entry"><span>Entry</span><b>$100</b></div>
        <button className={'stp' + (stop ? ' on' : '')} onClick={() => setStop(v => !v)}><span>Stop</span><b>$95</b><em>{stop ? '✓ set' : 'tap to set'}</em></button>
      </div>
      <p className="af-out">{stop && target ? <>Risk <b className="dn">$5</b> to make <b className="up">$10</b>: a 1 to 2 plan, written down before you click.</> : 'Set both to see your plan.'}</p>
    </div>
  );
}

function DemoLeverage({ onTry }: { onTry: () => void }) {
  const [lev, setLev] = useState(1);
  const lost = Math.min(100, lev);
  const tone = lev >= 25 ? 'dn' : lev >= 10 ? 'warn' : 'up';
  return (
    <div className="af-d3">
      <p>Leverage multiplies every move. Drag it and watch what a <b>1% move against you</b> does.</p>
      <div className="af-lev"><b className={tone}>{lev}×</b><input type="range" min={1} max={100} value={lev} onChange={e => { setLev(+e.target.value); onTry(); }} aria-label="Leverage" /></div>
      <div className="af-meter"><i className={tone} style={{ width: `${lost}%` }} /></div>
      <p className="af-out">A 1% move costs <b className={tone}>{lost}%</b> of your margin{lev >= 100 ? ': gone. That is a liquidation.' : lev >= 25 ? `. About ${Math.ceil(100 / lev)}% would wipe you out.` : '.'}</p>
    </div>
  );
}
