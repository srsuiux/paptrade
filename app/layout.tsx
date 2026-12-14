import type { Metadata } from 'next';
import './globals.css';
import { THEME_SCRIPT } from '@/lib/themeScript';

export const metadata: Metadata = { title: 'Practice Trading', description: 'Practice crypto futures and investing with fake money.' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="black" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
