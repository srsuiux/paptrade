import type { Metadata } from 'next';
import MoversView from '@/components/dash/MoversView';

export const metadata: Metadata = { title: 'Movers · paptrade' };

export default function MoversPage() {
  return <MoversView />;
}
