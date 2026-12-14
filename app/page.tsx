import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Landing from '@/components/Landing';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';

/** The landing page. A visitor who already has a session goes straight to the trading screen. */
export default async function Home() {
  const jar = await cookies();
  if (readSessionName(jar.get(SESSION_COOKIE)?.value)) redirect('/practice-trade');
  return <Landing />;
}
