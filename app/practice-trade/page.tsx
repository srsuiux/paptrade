import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Trader from '@/components/Trader';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';
import LocalDbGate from '@/components/LocalDbGate';

export const metadata: Metadata = { title: 'paptrade' };

/** The trading screen. Without a session the visitor is sent back to the landing page to pick a name. */
export default async function PracticeTrade() {
  const jar = await cookies();
  const user = readSessionName(jar.get(SESSION_COOKIE)?.value);
  if (!user) redirect('/');
  return <LocalDbGate user={user}><Trader user={user} /></LocalDbGate>;
}
