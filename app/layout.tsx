import type { Metadata, Viewport } from 'next';
import { Poppins, Tourney } from 'next/font/google';
import './globals.css';
import { RegisterSW } from '@/components/RegisterSW';
import { themeScript } from '@/components/ThemeToggle';

// Self-hosted at build time, so the fonts also work offline.
const poppins = Poppins({ subsets: ['latin'], weight: ['400', '500', '600', '700', '900'], variable: '--font-poppins' });
const tourney = Tourney({ subsets: ['latin'], weight: ['700', '900'], style: ['normal', 'italic'], variable: '--font-tourney' });

export const metadata: Metadata = {
  title: 'Clash Ref',
  description: 'Lightweight match board and scorer for Clash League refs and organisers',
  appleWebApp: { capable: true, title: 'Clash Ref', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.svg', apple: '/icon-192.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Pinch-zoom stays on for legibility; the scorer blocks it on its own surface to avoid mis-taps.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f6f5fa' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NZ" className={`${poppins.variable} ${tourney.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
