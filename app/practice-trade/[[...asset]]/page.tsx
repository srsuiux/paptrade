import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import Trader from '@/components/Trader';
import Dashboard from '@/components/Dashboard';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';
import LocalDbGate from '@/components/LocalDbGate';
import { ASSET_RE, tfOf } from '@/lib/popout';

export const metadata: Metadata = { title: 'paptrade' };

/** /practice-trade is the price dashboard; /practice-trade/<asset>/<timeframe> is that asset's trading screen (the timeframe may be left off). Without a session the visitor is sent to the landing page to pick a name, and then on to the asset in the link. */
export default async function PracticeTrade({ params, searchParams }: { params: Promise<{ asset?: string[] }>; searchParams: Promise<{ chart?: string }> }) {
  const [asset, frame, ...rest] = (await params).asset ?? [];
  if (rest.length || (asset && !ASSET_RE.test(asset)) || (frame && !tfOf(frame))) notFound();
  const jar = await cookies();
  const user = readSessionName(jar.get(SESSION_COOKIE)?.value);
  if (!user) redirect(asset ? `/?asset=${asset.toLowerCase()}${frame ? `&tf=${frame.toLowerCase()}` : ''}` : '/');
  const chart = !!asset || !!(await searchParams).chart;   // ?chart= is the older form of a chart tab's address
  return <LocalDbGate user={user}>{chart ? <Trader user={user} /> : <Dashboard user={user} />}</LocalDbGate>;
}
