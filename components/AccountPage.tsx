'use client';
// Accounts on one page: sign in, make an account, set up its database. It also covers what the app may
// need later: a name from before accounts existed, a locked account, and an account with no database.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Copy, Database, Dices, Download, Eye, EyeOff, Lock, ShieldCheck, Trash2, User } from 'lucide-react';
import { afterSignIn } from '@/lib/popout';
import { cleanName, endSession, startSession } from '@/lib/session';
import {
  activeAccount, checkPassword, createAccount, deleteAccountAndDb, getAccount, hasAccountData, hasIndexedDb, initDb, legacyDataKeys, listAccounts, markSignedIn, parseBackup, signOutLocal,
  type Backup, type LocalAccount,
} from '@/lib/localdb';
import { useTheme } from '@/lib/theme';
import LocalDbGate, { DatabasePanel } from './LocalDbGate';
import { Bone } from './dash/Skeleton';

const MIN_PASSWORD = 4;
const PROMISES = [
  ['No real money, ever', 'No real orders are placed. Every dollar here is practice money.'],
  ['Not financial advice', 'Signals, the model and news sentiment are unproven and can be wrong.'],
  ['Practice is easier than the real thing', 'No nerves and no slippage here. A good result does not promise one with real money.'],
  ['Prices can lag', 'Some prices are delayed. If a feed fails, the app switches to simulated prices and says so.'],
  ['Your data stays on this device', 'It lives in a database in this browser. Clearing site data deletes it, so download a backup now and then.'],
] as const;

/** Signed in: on to the dashboard, or the asset a shared link named. A full load, so every screen sees the new session. */
function enter(name: string) {
  startSession(name);
  const q = new URLSearchParams(window.location.search);
  window.location.replace(afterSignIn(q.get('asset'), q.get('tf')));
}

// the list last shown, so coming back to the page does not wait for it again
let seenAccts: LocalAccount[] | null = null;

export default function AccountPage({ session }: { session: string | null }) {
  useTheme();
  const [accts, setAccts] = useState<LocalAccount[] | null>(() => seenAccts);
  const [target, setTarget] = useState<LocalAccount | null>(null);   // an existing account being signed in to
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [legacy, setLegacy] = useState(0);
  // the new account
  const [rawName, setRawName] = useState('');
  const [locked, setLocked] = useState(false);
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [show, setShow] = useState(false);
  const [kept, setKept] = useState('');   // how the generated or typed password was saved
  const [rawDb, setRawDb] = useState<string | null>(null);   // null until typed: the name is suggested
  const [from, setFrom] = useState<'fresh' | 'local' | 'file'>('fresh');
  const [backup, setBackup] = useState<Backup | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [signedIn, setSignedIn] = useState<LocalAccount | null>(null);

  useEffect(() => { if (accts) seenAccts = accts; }, [accts]);
  useEffect(() => {
    (async () => {
      if (!hasIndexedDb()) { setError('This browser has no local database (IndexedDB). Private windows in some browsers turn it off.'); setAccts([]); return; }
      try {
        const items = legacyDataKeys().length; setLegacy(items); if (items) setFrom('local');
        const mine = session ? await getAccount(session) : null;
        if (mine) {
          const open = activeAccount()?.id === mine.id || !mine.hash;
          if (open && mine.db) {
            await markSignedIn(mine);
            if (new URLSearchParams(window.location.search).has('asset')) enter(mine.name); else setSignedIn(mine);
            return;
          }
          setTarget(mine);
        } else if (session) setRawName(session);   // used the app before accounts: keep the name
        const all = await listAccounts();
        if (!session && hasAccountData()) {   // the session ran out: that account signs in again
          const last = all.find(a => a.id === activeAccount()?.id);
          if (last?.db) { if (last.hash) setTarget(last); else { await markSignedIn(last); enter(last.name); return; } }
        }
        setAccts(all);
      } catch (e) { setError((e as Error).message || 'The local database could not be read.'); setAccts([]); }
    })();
  }, [session]);

  const name = cleanName(rawName);
  const dbName = rawDb ?? (target || name ? `${target?.name ?? name}'s trading` : '');
  const unlocked = !!target && (!target.hash || activeAccount()?.id === target.id);
  const needsPassword = !!target && !unlocked;
  const needsDb = !!target && unlocked && !target.db;
  const fresh = accts !== null && !target;

  const pick = async (a: LocalAccount) => {
    setError(''); setPw('');
    if (!a.hash && a.db) { await markSignedIn(a); enter(a.name); return; }
    setTarget(a);
  };
  const run = async (e: FormEvent, job: () => Promise<string | void>) => {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try { const problem = await job(); if (problem) setError(problem); } catch (x) { setError((x as Error).message || 'Something went wrong.'); }
    setBusy(false);
  };
  const dbProblem = () => {
    const n = dbName.trim().replace(/\s+/g, ' ');
    return n.length < 2 || n.length > 40 ? 'Database name: 2 to 40 characters.' : from === 'file' && !backup ? 'Choose a backup file first.' : '';
  };
  const setUp = async (a: LocalAccount) => {
    const next = await initDb(a, dbName.trim().replace(/\s+/g, ' '), { keepLocal: from === 'local', backup: from === 'file' ? backup : null });
    await markSignedIn(next); enter(next.name);
  };

  const signIn = (e: FormEvent) => run(e, async () => {
    if (!target) return;
    if (!(await checkPassword(target, pw))) { setPw(''); return 'That is not the password.'; }
    await markSignedIn(target);
    if (target.db) enter(target.name); else { setPw(''); setTarget({ ...target }); }
  });
  const finishDb = (e: FormEvent) => run(e, async () => {
    const problem = dbProblem(); if (problem) return problem;
    await markSignedIn(target!); await setUp(target!);
  });
  const create = (e: FormEvent) => run(e, async () => {
    if (!name) return 'Name: 2 to 20 letters, numbers, spaces, dots, dashes or underscores.';
    if (await getAccount(name)) return `“${name}” already has an account here. Sign in instead.`;
    if (locked && pw.length < MIN_PASSWORD) return `Password: at least ${MIN_PASSWORD} characters.`;
    if (locked && pw !== pw2) return 'The two passwords are different.';
    const problem = dbProblem(); if (problem) return problem;
    if (!agreed) return 'Tick “I understand” to go on.';
    const a = await createAccount(name, locked ? pw : '');
    await markSignedIn(a); setTarget(a);   // if the database step fails, only that step is left to redo
    await setUp(a);
  });

  const generate = () => { const p = makePassword(); setPw(p); setPw2(p); setShow(true); setKept(''); };
  const copy = async () => { try { await navigator.clipboard.writeText(pw); setKept('Copied. Paste it into your password manager.'); } catch { setKept('Copy is blocked here. Use Download instead.'); } };
  const download = () => {
    const who = name ?? 'account';
    const text = `paptrade: local account password\n\nAccount:  ${who}\nPassword: ${pw}\nSite:     ${location.origin}\n\nThis password only unlocks paptrade in this browser. It cannot be reset.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = `paptrade-password-${who.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); setKept('Saved to your downloads. Keep it somewhere safe.');
  };
  const leave = async () => { await signOutLocal(); endSession(); window.location.replace('/account'); };

  const database = (
    <Step icon={Database} title="2. Database" note="Where your balance, trades and notes are kept, on this device.">
      <label className="acfield">Name<input value={dbName} maxLength={40} onChange={e => setRawDb(e.target.value)} spellCheck={false} /></label>
      <div className="acchips" role="group" aria-label="Start with">
        {legacy > 0 && <Chip on={from === 'local'} onClick={() => setFrom('local')}>Bring my {legacy} saved items</Chip>}
        <Chip on={from === 'fresh'} onClick={() => setFrom('fresh')}>Start empty</Chip>
        <Chip on={from === 'file'} onClick={() => setFrom('file')}>Restore a backup</Chip>
      </div>
      {from === 'file' && <label className="acfield">Backup file (.json)
        <input type="file" accept="application/json,.json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { setBackup(parseBackup(await f.text())); setError(''); } catch (x) { setBackup(null); setError((x as Error).message); } }} />
        {backup && <small>“{backup.name}”, {Object.keys(backup.data).length} items</small>}
      </label>}
      {legacy > 0 && from === 'fresh' && <p className="acnote warn">The data already in this browser will be removed.</p>}
    </Step>
  );
  const foot = (label: string) => (
    <div className="acfoot">
      <p className="acerr" role="alert">{error}</p>
      <button type="submit" className="acgo" disabled={busy}>{busy ? 'Working…' : label}<ArrowRight /></button>
    </div>
  );

  if (signedIn) return <div className="acpage"><LocalDbGate user={signedIn.name} fallback={<main className="acmain"><Bone w={260} h={28} /><Bone h={180} r={18} /></main>}><SignedIn acct={signedIn} onLeave={leave} /></LocalDbGate></div>;

  return (
    <div className="acpage">
      <main className="acmain">
        <div>
          <h1>{needsPassword ? `Hi ${target!.name}, your password?` : needsDb ? 'Set up your database' : session ? 'Keep your practice in a database' : 'Set up your account'}</h1>
          <p className="acnote">Everything is saved on this device only. No server, no email.</p>
          {session && <button className="acquiet" onClick={leave}>Sign out</button>}
        </div>

        {accts === null ? <div className="acsteps" role="status" aria-label="Loading">{[0, 1, 2].map(i => <Bone key={i} h={220} r={18} />)}</div> : <>
          {fresh && !session && accts.length > 0 && (
            <section aria-label="Sign in">
              <h2>Sign in</h2>
              {legacy > 0 && <p className="acnote warn">Signing in replaces what you did as a guest. To keep it, make a new account below.</p>}
              <AccountList accounts={accts} onPick={a => void pick(a)} onDeleted={id => setAccts(list => (list ?? []).filter(a => a.id !== id))} />
            </section>
          )}

          {needsPassword && (
            <form onSubmit={signIn} className="acform">
              <div className="acsteps one">
                <Step icon={Lock} title="Password" note={target!.dbName ?? 'This account is locked.'}>
                  <label className="acfield">Password<input type="password" autoFocus value={pw} autoComplete="current-password" onChange={e => setPw(e.target.value)} /></label>
                  {!session && <button type="button" className="acquiet" onClick={() => { setTarget(null); setError(''); setPw(''); }}>Not {target!.name}?</button>}
                </Step>
              </div>
              {foot('Sign in')}
            </form>
          )}

          {needsDb && <form onSubmit={finishDb} className="acform"><div className="acsteps one">{database}</div>{foot('Create my database')}</form>}

          {fresh && (
            <form onSubmit={create} className="acform" autoComplete="on">
              {!session && accts.length > 0 && <h2>New account</h2>}
              <div className="acsteps">
                <Step icon={User} title="1. You" note="A name, and a password if you want one.">
                  <label className="acfield">Name<input value={rawName} maxLength={20} readOnly={!!session} name="username" autoComplete="username" spellCheck={false} placeholder="Your name" onChange={e => { setRawName(e.target.value); setError(''); }} /></label>
                  <label className="accheck"><input type="checkbox" checked={locked} onChange={e => setLocked(e.target.checked)} /> Lock with a password</label>
                  {locked && <>
                    <label className="acfield">Password
                      <span className="acpw">
                        <input type={show ? 'text' : 'password'} name="new-password" autoComplete="new-password" value={pw} spellCheck={false} onChange={e => { setPw(e.target.value); setKept(''); }} />
                        <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>{show ? <EyeOff /> : <Eye />}</button>
                      </span>
                    </label>
                    <label className="acfield">Type it again<input type={show ? 'text' : 'password'} name="confirm-password" autoComplete="new-password" value={pw2} spellCheck={false} onChange={e => setPw2(e.target.value)} /></label>
                    <div className="acchips">
                      <button type="button" onClick={generate}><Dices />Generate</button>
                      <button type="button" disabled={!pw} onClick={() => void copy()}><Copy />Copy</button>
                      <button type="button" disabled={!pw || pw !== pw2} onClick={download}><Download />Download</button>
                    </div>
                    <p className="acnote">{kept || 'It cannot be reset, so save it. It stops others signing in through the app; it does not encrypt your data.'}</p>
                  </>}
                </Step>
                {database}
                <Step icon={ShieldCheck} title="3. Before you start" note="The honest part.">
                  <ul className="acpromises">{PROMISES.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}</ul>
                  <label className="accheck"><input type="checkbox" checked={agreed} onChange={e => { setAgreed(e.target.checked); setError(''); }} /> I understand</label>
                </Step>
              </div>
              {foot('Create account')}
            </form>
          )}
          {!fresh && !needsPassword && !needsDb && error && <p className="acerr" role="alert">{error}</p>}
        </>}
      </main>
    </div>
  );
}

/** Accounts on this device. Each can be deleted, after saying so twice. */
function AccountList({ accounts, onPick, onDeleted }: { accounts: LocalAccount[]; onPick?: (a: LocalAccount) => void; onDeleted: (id: string) => void }) {
  const [asking, setAsking] = useState('');
  const [error, setError] = useState('');
  const remove = async (a: LocalAccount) => {
    setError('');
    try { await deleteAccountAndDb(a); setAsking(''); onDeleted(a.id); } catch (x) { setError((x as Error).message || 'Could not delete that account.'); }
  };
  return (
    <>
      <div className="acaccounts">{accounts.map(a => (
        <div key={a.id} className={'acacct' + (asking === a.id ? ' asking' : '')}>
          {asking === a.id ? (
            <>
              <span><b>Delete {a.name}?</b><small>Their balance, trades and notes go for good.</small></span>
              <button type="button" className="acdel yes" onClick={() => void remove(a)}>Delete</button>
              <button type="button" className="acdel" autoFocus onClick={() => setAsking('')}>Keep</button>
            </>
          ) : (
            <>
              <button type="button" className="acpick" disabled={!onPick} onClick={() => onPick?.(a)}>
                <i aria-hidden="true">{a.name.slice(0, 1).toUpperCase()}</i>
                <span><b>{a.name}</b><small>{a.dbName ?? 'No database yet'}</small></span>
                {onPick && (a.hash ? <Lock aria-label="Asks for a password" /> : <ArrowRight aria-hidden="true" />)}
              </button>
              <button type="button" className="acdel" onClick={() => { setAsking(a.id); setError(''); }} aria-label={`Delete account ${a.name}`} title="Delete account"><Trash2 /></button>
            </>
          )}
        </div>
      ))}</div>
      {error && <p className="acerr" role="alert">{error}</p>}
    </>
  );
}

function SignedIn({ acct, onLeave }: { acct: LocalAccount; onLeave: () => void }) {
  const [panel, setPanel] = useState(false);
  const [others, setOthers] = useState<LocalAccount[]>([]);
  useEffect(() => { listAccounts().then(all => setOthers(all.filter(a => a.id !== acct.id))).catch(() => {}); }, [acct.id]);
  return (
    <main className="acmain">
      <div>
        <h1>Hi {acct.name}, you are set up</h1>
        <p className="acnote">Your trades and log are saved in “{acct.dbName}” on this device.</p>
      </div>
      <div className="acsteps one">
        <Step icon={Database} title="Database and backup" note="Download a backup now and then: clearing site data deletes the database.">
          <div className="acchips">
            <button type="button" onClick={() => setPanel(true)}><Download />Manage and back up</button>
            <button type="button" onClick={onLeave}>Sign out</button>
          </div>
        </Step>
      </div>
      {others.length > 0 && <section aria-label="Other accounts">
        <h2>Other accounts on this device</h2>
        <AccountList accounts={others} onDeleted={id => setOthers(list => list.filter(a => a.id !== id))} />
      </section>}
      {panel && <DatabasePanel user={acct.name} onClose={() => setPanel(false)} />}
    </main>
  );
}

function Step({ icon: I, title, note, children }: { icon: typeof User; title: string; note: string; children: ReactNode }) {
  return (
    <section className="acstep" aria-label={title}>
      <i aria-hidden="true"><I /></i>
      <div><h3>{title}</h3><p className="acnote">{note}</p></div>
      {children}
    </section>
  );
}
const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) =>
  <button type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={onClick}>{children}</button>;

/** A strong, readable password: 4 groups of 4 without look-alikes (0/O, 1/l/I). */
function makePassword(): string {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = new Uint32Array(16); crypto.getRandomValues(r);
  const ch = Array.from(r, v => abc[v % abc.length]);
  return [0, 4, 8, 12].map(i => ch.slice(i, i + 4).join('')).join('-');
}
