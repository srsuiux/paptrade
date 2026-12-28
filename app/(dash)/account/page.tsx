import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import AccountPage from '@/components/AccountPage';
import { SESSION_COOKIE, readSessionName } from '@/lib/session';

export const metadata: Metadata = { title: 'Account · paptrade' };

/** The one place for making an account, signing in and setting up the database. */
export default async function Account() {
  return <AccountPage session={readSessionName((await cookies()).get(SESSION_COOKIE)?.value) ?? null} />;
}
