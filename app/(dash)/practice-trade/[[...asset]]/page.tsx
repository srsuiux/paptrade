import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Trader from '@/components/Trader';
import HomeView from '@/components/dash/HomeView';
import { ASSET_RE, tfOf } from '@/lib/popout';

export const metadata: Metadata = { title: 'paptrade' };

/** /practice-trade is the dashboard's home; /practice-trade/<asset>/<timeframe> is that asset's trading screen (the timeframe may be left off). */
export default async function PracticeTrade({ params, searchParams }: { params: Promise<{ asset?: string[] }>; searchParams: Promise<{ chart?: string }> }) {
  const [asset, frame, ...rest] = (await params).asset ?? [];
  if (rest.length || (asset && !ASSET_RE.test(asset)) || (frame && !tfOf(frame))) notFound();
  const chart = !!asset || !!(await searchParams).chart;   // ?chart= is the older form of a chart tab's address
  return chart ? <Trader /> : <HomeView />;   // the layout has opened the database, or left a guest with this browser's data
}
