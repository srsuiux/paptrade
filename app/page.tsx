import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Landing from '@/components/Landing';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';
import { afterSignIn } from '@/lib/popout';

/** The landing page. A visitor who already has a session goes straight to the trading screen. */
export default async function Home({ searchParams }: { searchParams: Promise<{ asset?: string; tf?: string }> }) {
  const { asset, tf } = await searchParams;
  const jar = await cookies();
  if (readSessionName(jar.get(SESSION_COOKIE)?.value)) redirect(afterSignIn(asset, tf));
  return <Landing />;
}
