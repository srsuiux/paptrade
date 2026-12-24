import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Landing from '@/components/Landing';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';
import { ASSET_RE } from '@/lib/popout';

/** The landing page. A visitor who already has a session goes straight to the trading screen. */
export default async function Home({ searchParams }: { searchParams: Promise<{ asset?: string }> }) {
  const { asset } = await searchParams;
  const jar = await cookies();
  if (readSessionName(jar.get(SESSION_COOKIE)?.value)) redirect(typeof asset === 'string' && ASSET_RE.test(asset) ? `/practice-trade/${asset.toLowerCase()}` : '/practice-trade');
  return <Landing />;
}
