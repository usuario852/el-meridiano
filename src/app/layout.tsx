import type { Metadata, Viewport } from 'next';
import { Fraunces, Geist_Mono, Newsreader, Plus_Jakarta_Sans } from 'next/font/google';
import { EditorialInkFilter } from '@/components/EditorialInkFilter';
import './globals.css';

// MD #2 §3: las 4 familias tipográficas. Ninguna se sustituye por fuentes del sistema.
// [ERRATA v1.1] next/font/google en lugar de @import; variables CSS según MD #2 §3.1.
const fraunces = Fraunces({ subsets: ['latin'], axes: ['opsz', 'SOFT', 'WONK'], style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const newsreader = Newsreader({ subsets: ['latin'], axes: ['opsz'], style: ['normal', 'italic'], variable: '--font-serif', display: 'swap' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-ui', display: 'swap' });
const geistMono = Geist_Mono({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'El Meridiano — Edición 06:45 AM',
  description: 'Síntesis Multi-Fuente, Mercados y Análisis de Doble Eje. Lima, Perú.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F6F3EC' },
    { media: '(prefers-color-scheme: dark)', color: '#121210' },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="es"
      className={`${fraunces.variable} ${newsreader.variable} ${jakarta.variable} ${geistMono.variable}`}
    >
      <body>
        <EditorialInkFilter />
        {children}
      </body>
    </html>
  );
}
