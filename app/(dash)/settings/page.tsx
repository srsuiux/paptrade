import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import SettingsView from '@/components/dash/SettingsView';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';

export const metadata: Metadata = { title: 'Settings · paptrade' };

export default async function SettingsPage() {
  const user = readSessionName((await cookies()).get(SESSION_COOKIE)?.value) ?? null;
  return <SettingsView user={user} />;
}
