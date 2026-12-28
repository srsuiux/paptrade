import type { Metadata } from 'next';
import TradesView from '@/components/dash/TradesView';

export const metadata: Metadata = { title: 'Trade · paptrade' };

export default function TradePage() {
  return <TradesView />;
}
