import type { Metadata } from 'next';
import NewsView from '@/components/dash/NewsView';

export const metadata: Metadata = { title: 'News · paptrade' };

export default function NewsPage() {
  return <NewsView />;
}
