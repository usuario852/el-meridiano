import type { MetadataRoute } from 'next';

/** App instalable (v1.3): Android/Chrome la ofrece como app; iPhone la añade a la pantalla de inicio. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'El Meridiano',
    short_name: 'Meridiano',
    description: 'Diario digital de Lima: el Perú y el mundo cada mañana a las 06:45.',
    lang: 'es-PE',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#F4F0E7',
    theme_color: '#F4F0E7',
    categories: ['news', 'finance'],
    icons: [
      { src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'En vivo', url: '/en-vivo', icons: [{ src: '/brand/icon-192.png', sizes: '192x192' }] },
      { name: 'Mercados', url: '/seccion/mercados', icons: [{ src: '/brand/icon-192.png', sizes: '192x192' }] },
      { name: 'Buscar', url: '/buscar', icons: [{ src: '/brand/icon-192.png', sizes: '192x192' }] },
      { name: 'Hemeroteca', url: '/hemeroteca', icons: [{ src: '/brand/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
