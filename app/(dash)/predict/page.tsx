import type { Metadata } from 'next';
import PredictView from '@/components/dash/PredictView';

export const metadata: Metadata = { title: 'Predict · paptrade' };

export default function PredictPage() {
  return <PredictView />;
}
