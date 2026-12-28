import type { Metadata } from 'next';
import GameApp from '@/components/game/GameApp';
import './game.css';

export const metadata: Metadata = { title: 'Learn · paptrade' };

/** The beginner course, lesson by lesson. */
export default function LearnPage() {
  return <GameApp />;
}
