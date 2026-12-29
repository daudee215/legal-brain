import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { ErrorReporter } from '../components/shell/ErrorReporter';
import { contentSecurityPolicy, FRAME_BUSTER, LOAD_GUARD } from '../lib/csp';

// Only in the built site: the dev server needs eval for hot reload.
const CSP = process.env.NODE_ENV === 'production' ? contentSecurityPolicy(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '') : '';

// Only Inter is on every screen, so only it is fetched ahead of the scripts; the other two come when a page first uses them.
const inter = localFont({
  src: './fonts/inter.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
});
const display = localFont({
  src: './fonts/cormorant-garamond.woff2',
  weight: '500 700',
  variable: '--font-display',
  adjustFontFallback: 'Times New Roman',
  preload: false,
  display: 'swap',
});
const reading = localFont({
  src: './fonts/source-serif-4.woff2',
  weight: '400 600',
  variable: '--font-reading-face',
  adjustFontFallback: 'Times New Roman',
  preload: false,
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Wakeel Pro — Practice dashboard for Pakistani lawyers',
  description: 'Save fees and save time: cases, cause lists, free court judgments and drafts in one place for your whole practice.',
  metadataBase: new URL('https://wakeelpropk.com'),
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Wakeel Pro',
    title: 'Wakeel Pro — Save fees, save time: your practice, courts and law in one place',
    description: 'Cases, cause lists, free court judgments and drafts — one secure dashboard for you and your chamber.',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Wakeel Pro — Save fees, save time: your practice, courts and law in one place' }],
    locale: 'en_PK',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Wakeel Pro — Save fees, save time: your practice, courts and law in one place',
    description: 'Cases, cause lists, free court judgments and drafts — one secure dashboard for you and your chamber.',
    images: ['/og.png'],
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: { capable: true, title: 'Wakeel Pro', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#3a2a1d' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable} ${reading.variable}`}>
      <head>
        {CSP && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
        <script dangerouslySetInnerHTML={{ __html: FRAME_BUSTER }} />
        <script dangerouslySetInnerHTML={{ __html: LOAD_GUARD }} />
      </head>
      <body>
        {children}
        <ErrorReporter />
      </body>
    </html>
  );
}
