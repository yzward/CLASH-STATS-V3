import type { Metadata, Viewport } from 'next';
import './globals.css';
import { RegisterSW } from '@/components/RegisterSW';

export const metadata: Metadata = {
  title: 'Clash Ref',
  description: 'Lightweight match board and scorer for Clash League refs and organisers',
  appleWebApp: { capable: true, title: 'Clash Ref', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.svg', apple: '/icon-192.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0b0b10',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NZ">
      <body className="min-h-dvh antialiased font-sans">
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
