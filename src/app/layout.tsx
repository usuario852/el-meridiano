import type { Metadata, Viewport } from 'next';
import { Libre_Franklin, Source_Sans_3 } from 'next/font/google';
import { EditorialInkFilter } from '@/components/EditorialInkFilter';
import { AppProviders } from '@/components/AppProviders';
import './globals.css';
import './portada.css';
import './modulos.css';
import './mercados.css';
import './dossier.css';
import './noche.css';

// MD #2 v1.2 §3.1: solo dos sans de diario. Cero serif, cero mono.
const franklin = Libre_Franklin({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--f-head', display: 'swap' });
const sourceSans = Source_Sans_3({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--f-text', display: 'swap' });

export const metadata: Metadata = {
  title: 'El Meridiano — Edición 06:45',
  description: 'Diario digital de Lima: el Perú y el mundo cada mañana a las 06:45.',
  applicationName: 'El Meridiano',
  // iPhone: «Añadir a pantalla de inicio» abre a pantalla completa, con su nombre corto.
  appleWebApp: { capable: true, title: 'Meridiano', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F4F0E7' },
    { media: '(prefers-color-scheme: dark)', color: '#141311' },
  ],
};

/**
 * Fija la tinta antes del primer pintado (sin destello blanco de noche): la elección guardada o,
 * si nunca se eligió, la del sistema operativo.
 */
const INK_SCRIPT = `try{var t=localStorage.getItem('meridiano:tinta');if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'night':'day';document.documentElement.dataset.ink=t;var m=document.getElementById('theme-color');if(m)m.setAttribute('content',t==='night'?'#141311':'#F4F0E7')}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" data-ink="day" className={`${franklin.variable} ${sourceSans.variable}`} suppressHydrationWarning>
      <head>
        {/* Color de la barra de estado y de Safari: sigue al modo que elige el lector, no solo al del sistema. */}
        <meta name="theme-color" id="theme-color" content="#F4F0E7" />
        <script dangerouslySetInnerHTML={{ __html: INK_SCRIPT }} />
      </head>
      <body>
        <EditorialInkFilter />
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
