import { cookies } from 'next/headers';
import { Suspense } from 'react';
import DashShell from '@/components/dash/DashShell';
import { NAV_COOKIE, navChoice } from '@/lib/navState';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';

/** The sidebar and header shared by the dashboard's pages. It stays in place while moving between them. */
export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const user = readSessionName(jar.get(SESSION_COOKIE)?.value) ?? null;
  const nav = navChoice(jar.get(NAV_COOKIE)?.value);
  return <Suspense fallback={<div className="skalone" />}><DashShell user={user} nav={nav}>{children}</DashShell></Suspense>;
}
