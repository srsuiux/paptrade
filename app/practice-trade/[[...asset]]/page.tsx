import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import Trader from '@/components/Trader';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';
import LocalDbGate from '@/components/LocalDbGate';
import { ASSET_RE } from '@/lib/popout';

export const metadata: Metadata = { title: 'paptrade' };

/** The trading screen. Without a session the visitor is sent to the landing page to pick a name, and then on to the asset in the link. */
export default async function PracticeTrade({ params }: { params: Promise<{ asset?: string[] }> }) {
  const [asset, ...rest] = (await params).asset ?? [];
  if (rest.length || (asset && !ASSET_RE.test(asset))) notFound();
  const jar = await cookies();
  const user = readSessionName(jar.get(SESSION_COOKIE)?.value);
  if (!user) redirect(asset ? `/?asset=${asset.toLowerCase()}` : '/');
  return <LocalDbGate user={user}><Trader user={user} /></LocalDbGate>;
}
