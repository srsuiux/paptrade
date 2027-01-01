import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import ChartOnly from '@/components/ChartOnly';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';

export const metadata: Metadata = { title: 'freecoinbase-chart' };

/** /jc?asset=btc&tf=15m is the chart on its own, for crypto and metals. */
export default async function ChartPage() {
  const user = readSessionName((await cookies()).get(SESSION_COOKIE)?.value) ?? null;
  return <ChartOnly user={user} />;
}
