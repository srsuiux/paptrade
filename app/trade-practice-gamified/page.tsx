import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import GameApp from '@/components/game/GameApp';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';
import LocalDbGate from '@/components/LocalDbGate';
import './game.css';

export const metadata: Metadata = { title: 'Trade Quest · paptrade' };

/** Gamified practice on BTC-PERP and ETH-PERP. Without a session the visitor picks a name on the landing page first. */
export default async function TradePracticeGamified() {
  const jar = await cookies();
  const user = readSessionName(jar.get(SESSION_COOKIE)?.value);
  if (!user) redirect('/');
  return <LocalDbGate user={user}><GameApp user={user} /></LocalDbGate>;
}
