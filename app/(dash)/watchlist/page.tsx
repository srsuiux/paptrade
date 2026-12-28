import type { Metadata } from 'next';
import WatchlistView from '@/components/dash/WatchlistView';

export const metadata: Metadata = { title: 'Watchlist · paptrade' };

export default function WatchlistPage() {
  return <WatchlistView />;
}
