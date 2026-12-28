'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Bot, Database, LogOut, Monitor, Moon, Palette, Plus, Sun, User, Wallet } from 'lucide-react';
import { usd } from '@/lib/format';
import { loadAi, providerOf } from '@/lib/llm';
import { signOutLocal } from '@/lib/localdb';
import { endSession } from '@/lib/session';
import { setThemePref, useTheme, type ThemePref } from '@/lib/theme';
import { AI_CHANGED, SettingsHost, openSettings } from '../AiSettings';
import { DatabasePanel } from '../LocalDbGate';
import { useDash } from './DashShell';

const THEMES: [ThemePref, string, typeof Sun][] = [['light', 'Light', Sun], ['black', 'Dark', Moon], ['system', 'System', Monitor]];

function Card({ icon: I, title, note, children }: { icon: typeof Sun; title: string; note: string; children: ReactNode }) {
  return (
    <section className="panel setcard" aria-label={title}>
      <i aria-hidden="true"><I /></i>
      <div><h2>{title}</h2><p>{note}</p></div>
      <div className="setctl">{children}</div>
    </section>
  );
}

/** The app's general settings. What only changes the chart stays on the chart. */
export default function SettingsView({ user }: { user: string | null }) {
  const { acct, addFunds } = useDash();
  const { pref } = useTheme();
  const [database, setDatabase] = useState(false);
  const [ai, setAi] = useState('');
  useEffect(() => {
    const read = () => { const c = loadAi(); setAi(c.key && c.model ? providerOf(c.provider).label : 'Not set up'); };
    read(); window.addEventListener(AI_CHANGED, read);
    return () => window.removeEventListener(AI_CHANGED, read);
  }, []);

  return (
    <main className="dashmain page">
      <div className="setgrid">
        <Card icon={User} title="Account" note={user ? `Practising as ${user}.` : 'You are a guest. Set up an account to keep your history.'}>
          {user ? <button className="setbtn" onClick={async () => { await signOutLocal(); endSession(); window.location.replace('/account'); }}><LogOut />Sign out</button>
            : <Link className="setbtn" href="/account"><User />Set up account</Link>}
        </Card>
        <Card icon={Database} title="Database and backup" note={user ? 'Everything is saved in a local database on this device.' : 'No database yet. A guest’s history lives only in this browser.'}>
          {user ? <button className="setbtn" onClick={() => setDatabase(true)}><Database />Manage database</button>
            : <Link className="setbtn" href="/account"><Database />Create database</Link>}
        </Card>
        <Card icon={Palette} title="Appearance" note="How paptrade looks on this device.">
          {THEMES.map(([k, label, I]) => <button key={k} className={'setbtn' + (pref === k ? ' on' : '')} aria-pressed={pref === k} onClick={() => setThemePref(k)}><I />{label}</button>)}
        </Card>
        <Card icon={Bot} title="AI analyst" note={`Model provider: ${ai}. You use your own key, kept in this browser.`}>
          <button className="setbtn" onClick={openSettings}><Bot />AI model and key</button>
        </Card>
        <Card icon={Wallet} title="Portfolio practice balance" note={`Futures wallet: ${usd(acct.wallet)}. Add more, or reset to $0.`}>
          <button className="setbtn" onClick={addFunds}><Plus />Add or reset</button>
        </Card>
      </div>
      {database && user && <DatabasePanel user={user} onClose={() => setDatabase(false)} />}
      <SettingsHost />
    </main>
  );
}
