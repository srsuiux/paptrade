'use client';
// Opens the signed-in account's local database before the app reads any saved data.
// First time: name the database (and bring in data already in this browser, or restore a backup).
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { endSession } from '@/lib/session';
import {
  activeAccount, dbStats, deleteAccountAndDb, exportDb, getAccount, hasAccountData, hasIndexedDb, importIntoOpenDb,
  markSignedIn, openAccountDb, parseBackup, signOutLocal, type Backup, type DbStats,
} from '@/lib/localdb';

type Screen = { s: 'loading' } | { s: 'ready' } | { s: 'error'; msg: string };

// whose data this tab has already opened ('' for a guest), so coming back to a page does not flash the skeleton again
let opened: string | null = null;

/** Opens the signed-in account's database before anything reads saved data. A guest (no name) reads what is
 *  in this browser; so does a name from before accounts, until it sets up its account. */
export default function LocalDbGate({ user, fallback, children }: { user: string | null; fallback: ReactNode; children: ReactNode }) {
  const [screen, setScreen] = useState<Screen>(() => ({ s: opened === (user ?? '') ? 'ready' : 'loading' }));

  useEffect(() => {
    (async () => {
      if (!hasIndexedDb()) { setScreen({ s: 'error', msg: 'This browser has no local database (IndexedDB). Private windows in some browsers turn it off.' }); return; }
      try {
        const acct = user ? await getAccount(user) : null;
        // nobody is signed in, yet an account's data is still in this browser: it is not a guest's to see
        const locked = !user && hasAccountData();
        if (!acct && !locked) { opened = user ?? ''; setScreen({ s: 'ready' }); return; }
        const mine = !!acct && activeAccount()?.id === acct.id;
        // locked, or no database yet: /account asks, then comes back here
        if (!acct || !acct.db || (!mine && acct.hash)) {
          const [, root, asset, tf] = window.location.pathname.split('/');
          window.location.replace('/account' + (root === 'practice-trade' && asset ? `?asset=${asset}${tf ? `&tf=${tf}` : ''}` : ''));
          return;
        }
        if (!mine) await markSignedIn(acct);
        await openAccountDb(acct);
        opened = user ?? '';
        setScreen({ s: 'ready' });
      } catch (e) { setScreen({ s: 'error', msg: (e as Error).message || 'The local database could not be read.' }); }
    })();
    // another tab signed out or switched account: this tab's data is no longer the signed-in account's
    const on = (e: StorageEvent) => { if (e.key === 'paptrade.active') window.location.reload(); };
    window.addEventListener('storage', on); return () => window.removeEventListener('storage', on);
  }, [user]);

  const leave = async () => { await signOutLocal(); endSession(); window.location.replace('/account'); };

  if (screen.s === 'ready') return <>{children}</>;
  if (screen.s === 'loading') return <>{fallback}</>;
  return (
    <div className="dbgate">
      {screen.s === 'error' && (
        <Card title="Your database could not be opened" sub={screen.msg}>
          <div className="lactions"><button className="lghost" onClick={leave}>Sign out</button><button className="lgo" onClick={() => window.location.reload()}>Try again</button></div>
        </Card>
      )}
    </div>
  );
}

function Card({ title, sub, step, children }: { title: string; sub?: string; step?: [number, number]; children: ReactNode }) {
  return (
    <div className="lcard dbcard">
      {step && <div className="ostep" aria-label={`Step ${step[0]} of ${step[1]}`}>{Array.from({ length: step[1] }, (_, i) => <i key={i} className={i < step[0] ? 'on' : ''} />)}<span>Step {step[0]} of {step[1]}</span></div>}
      <h2>{title}</h2>
      {sub && <p className="lsub2">{sub}</p>}
      {children}
    </div>
  );
}

/* ---------- the database panel (settings) ---------- */

const kb = (n: number) => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`;

/** Shows the open database, and lets you back it up, restore it, sign out or delete it. */
export function DatabasePanel({ user, onClose }: { user: string; onClose: () => void }) {
  const [st, setSt] = useState<DbStats | null>(null);
  const [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const [restore, setRestore] = useState<Backup | null>(null);
  const [del, setDel] = useState(''), [askDel, setAskDel] = useState(false);
  useEffect(() => { dbStats().then(setSt).catch(e => setErr(e.message)); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);

  const download = async () => {
    try {
      const b = await exportDb(user), url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `${b.name.replace(/[^\w.-]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.paptrade.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); setMsg('Backup saved to your downloads.');
    } catch (e) { setErr((e as Error).message); }
  };
  const pick = async (f: File | undefined) => { if (!f) return; try { setRestore(parseBackup(await f.text())); setErr(''); } catch (e) { setErr((e as Error).message); } };
  const doRestore = async () => { if (!restore) return; await importIntoOpenDb(restore); window.location.reload(); };
  const signOut = async () => { await signOutLocal(); endSession(); window.location.replace('/account'); };
  const remove = async () => { const a = await getAccount(user); if (a) await deleteAccountAndDb(a); endSession(); window.location.replace('/account'); };

  return createPortal(
    <div className="lmodal" role="dialog" aria-modal="true" aria-labelledby="dbT" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lcard dbcard">
        <h2 id="dbT">Your database</h2>
        <p className="lsub2">Kept on this device, in this browser’s local database (IndexedDB). Nothing is sent to a server.</p>
        <dl className="dbstats">
          <div><dt>Name</dt><dd>{st?.name ?? '…'}</dd></div>
          <div><dt>Account</dt><dd>{user}</dd></div>
          <div><dt>Saved items</dt><dd>{st ? st.keys : '…'}</dd></div>
          <div><dt>Size</dt><dd>{st ? kb(st.bytes) : '…'}</dd></div>
          <div><dt>Created</dt><dd>{st ? new Date(st.created).toLocaleDateString() : '…'}</dd></div>
          <div><dt>Last saved</dt><dd>{st ? new Date(st.updated).toLocaleTimeString() : '…'}</dd></div>
        </dl>

        {restore ? (
          <div className="dbwarn">
            <b>Replace everything with “{restore.name}”?</b>
            <span>{Object.keys(restore.data).length} items, exported {new Date(restore.exported).toLocaleString()}. Everything in this database now is replaced. Download a backup first if you may want it.</span>
            <div className="lactions"><button className="lghost" onClick={() => setRestore(null)}>Cancel</button><button className="lgo dngr" onClick={doRestore}>Replace and reload</button></div>
          </div>
        ) : askDel ? (
          <div className="dbwarn">
            <b>Delete your account and database?</b>
            <span>Your balance, trades, notes, game progress and history are erased from this device. It cannot be undone.</span>
            <input className="oinput" value={del} onChange={e => setDel(e.target.value)} placeholder="Type DELETE to continue" aria-label="Type DELETE to confirm" />
            <div className="lactions"><button className="lghost" onClick={() => { setAskDel(false); setDel(''); }}>Cancel</button><button className="lgo dngr" disabled={del.trim().toUpperCase() !== 'DELETE'} onClick={remove}>Delete for good</button></div>
          </div>
        ) : (
          <div className="dbactions">
            <button className="dbrow" onClick={download}><b>Download a backup</b><span>Save the whole database as a .json file</span></button>
            <label className="dbrow"><b>Restore from a backup</b><span>Replace this database with a .json file</span><input type="file" accept="application/json,.json" hidden onChange={e => pick(e.target.files?.[0])} /></label>
            <button className="dbrow" onClick={signOut}><b>Sign out</b><span>Your data stays in the database for next time</span></button>
            <button className="dbrow dngr" onClick={() => setAskDel(true)}><b>Delete account and database…</b><span>Erase everything on this device</span></button>
          </div>
        )}
        <p className="lerr" role="alert">{err}</p>
        {msg && <p className="lnote left">{msg}</p>}
        <p className="lnote left">Clearing this browser’s site data also deletes the database. Download a backup now and then.</p>
        <div className="lactions"><button className="lghost" onClick={onClose}>Close</button></div>
      </div>
    </div>,
    document.body,
  );
}
