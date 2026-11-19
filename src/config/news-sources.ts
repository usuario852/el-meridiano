// src/config/news-sources.ts
export interface NewsFeedConfig {
  outletName: string;
  logoSlug: string;
  rssUrl: string;
  defaultGeo: 'PERU' | 'MUNDO' | 'AMBOS';
  defaultCategory: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
  lang: 'ES' | 'EN';
  priorityWeight: number; // 1.0 a 2.0 (Bloomberg Línea tiene 2.0)
  isPaywall: boolean;
}

export const OFFICIAL_NEWS_FEEDS: NewsFeedConfig[] = [
  // PRIORIDAD #1: EJE BLOOMBERG LÍNEA
  { outletName: 'Bloomberg Línea', logoSlug: '/logos/bloomberg-linea.png', rssUrl: 'https://www.bloomberglinea.com/arc/outboundfeeds/rss/?outputType=xml', defaultGeo: 'AMBOS', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 2.0, isPaywall: false },
  { outletName: 'Bloomberg Línea Perú', logoSlug: '/logos/bloomberg-linea.png', rssUrl: 'https://www.bloomberglinea.com/arc/outboundfeeds/rss/category/peru/?outputType=xml', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 2.0, isPaywall: false },

  // PRENSA ECONÓMICA Y POLÍTICA PERUANA
  { outletName: 'Gestión', logoSlug: '/logos/gestion.png', rssUrl: 'https://gestion.pe/arcio/rss/', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.8, isPaywall: true },
  { outletName: 'El Comercio (Economía)', logoSlug: '/logos/el-comercio.png', rssUrl: 'https://elcomercio.pe/arcio/rss/category/economia/', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.5, isPaywall: true },
  { outletName: 'El Comercio (Política)', logoSlug: '/logos/el-comercio.png', rssUrl: 'https://elcomercio.pe/arcio/rss/category/politica/', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.5, isPaywall: true },
  { outletName: 'La República (Política)', logoSlug: '/logos/la-republica.png', rssUrl: 'https://larepublica.pe/rss/politica.xml', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'La República (Economía)', logoSlug: '/logos/la-republica.png', rssUrl: 'https://larepublica.pe/rss/economia.xml', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'RPP Noticias', logoSlug: '/logos/rpp.png', rssUrl: 'https://rpp.pe/feed/economia', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },
  // v1.3: más medios para que cada dossier cruce 3+ fuentes
  { outletName: 'Andina', logoSlug: '/logos/andina.png', rssUrl: 'https://andina.pe/agencia/rss/1.xml', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'Correo', logoSlug: '/logos/correo.png', rssUrl: 'https://diariocorreo.pe/arc/outboundfeeds/rss/?outputType=xml', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.0, isPaywall: false },
  { outletName: 'IDL-Reporteros', logoSlug: '/logos/idl-reporteros.png', rssUrl: 'https://idl-reporteros.pe/feed/', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'El Comercio (Mundo)', logoSlug: '/logos/el-comercio.png', rssUrl: 'https://elcomercio.pe/arc/outboundfeeds/rss/category/mundo/?outputType=xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.3, isPaywall: true },
  { outletName: 'El Comercio (Deportes)', logoSlug: '/logos/el-comercio.png', rssUrl: 'https://elcomercio.pe/arc/outboundfeeds/rss/category/deporte-total/?outputType=xml', defaultGeo: 'PERU', defaultCategory: 'DEPORTES', lang: 'ES', priorityWeight: 1.2, isPaywall: false },
  { outletName: 'Depor', logoSlug: '/logos/depor.png', rssUrl: 'https://depor.com/arc/outboundfeeds/rss/?outputType=xml', defaultGeo: 'PERU', defaultCategory: 'DEPORTES', lang: 'ES', priorityWeight: 1.0, isPaywall: false },
  { outletName: 'BBC Mundo', logoSlug: '/logos/bbc.png', rssUrl: 'https://feeds.bbci.co.uk/mundo/rss.xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'France 24', logoSlug: '/logos/france24.png', rssUrl: 'https://www.france24.com/es/rss', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'DW', logoSlug: '/logos/dw.png', rssUrl: 'https://rss.dw.com/xml/rss-sp-all', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'The Wall Street Journal', logoSlug: '/logos/wsj.png', rssUrl: 'https://feeds.content.dowjones.io/public/rss/RSSWorldNews', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.6, isPaywall: true },

  // v1.5 · Fuentes oficiales del Perú (datos primarios). Sin RSS propio: Google News por dominio.
  { outletName: 'Gobierno del Perú (gob.pe)', logoSlug: '/logos/gob-pe.png', rssUrl: 'https://news.google.com/rss/search?q=site:gob.pe+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 0.8, isPaywall: false },
  { outletName: 'El Peruano', logoSlug: '/logos/el-peruano.png', rssUrl: 'https://news.google.com/rss/search?q=site:elperuano.pe+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.2, isPaywall: false },
  { outletName: 'BCRP e INEI', logoSlug: '/logos/bcrp.gif', rssUrl: 'https://news.google.com/rss/search?q=site:bcrp.gob.pe+OR+site:inei.gob.pe+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.4, isPaywall: false },
  { outletName: 'IGP, Senamhi e Indeci', logoSlug: '/logos/igp.png', rssUrl: 'https://news.google.com/rss/search?q=site:igp.gob.pe+OR+site:senamhi.gob.pe+OR+site:indeci.gob.pe+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.1, isPaywall: false },
  { outletName: 'RPP Noticias (Portada)', logoSlug: '/logos/rpp.png', rssUrl: 'https://rpp.pe/feed', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },

  // v1.5 · América Latina y mundo
  { outletName: 'RPP Noticias (Mundo)', logoSlug: '/logos/rpp.png', rssUrl: 'https://rpp.pe/feed/mundo', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.1, isPaywall: false },
  { outletName: 'La Tercera', logoSlug: '/logos/la-tercera.png', rssUrl: 'https://www.latercera.com/arc/outboundfeeds/rss/?outputType=xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.1, isPaywall: false },
  { outletName: 'El Tiempo (Colombia)', logoSlug: '/logos/el-tiempo.png', rssUrl: 'https://www.eltiempo.com/rss/mundo.xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.1, isPaywall: false },
  { outletName: 'Clarín', logoSlug: '/logos/clarin.png', rssUrl: 'https://www.clarin.com/rss/lo-ultimo/', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1, isPaywall: false },
  { outletName: 'Folha de S.Paulo', logoSlug: '/logos/folha.png', rssUrl: 'https://feeds.folha.uol.com.br/mundo/rss091.xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1, isPaywall: false },
  { outletName: 'Al Jazeera', logoSlug: '/logos/al-jazeera.png', rssUrl: 'https://www.aljazeera.com/xml/rss/all.xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'EN', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'BBC News (World)', logoSlug: '/logos/bbc.png', rssUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'EN', priorityWeight: 1.4, isPaywall: false },
  { outletName: 'Reuters', logoSlug: '/logos/reuters.png', rssUrl: 'https://news.google.com/rss/search?q=site:reuters.com+when:2d&hl=en-US&gl=US&ceid=US:en', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.6, isPaywall: false },
  { outletName: 'AP', logoSlug: '/logos/ap.png', rssUrl: 'https://news.google.com/rss/search?q=site:apnews.com+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'CNN en Español', logoSlug: '/logos/cnn.png', rssUrl: 'https://news.google.com/rss/search?q=site:cnnespanol.cnn.com+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.2, isPaywall: false },
  { outletName: 'El País (América)', logoSlug: '/logos/el-pais.png', rssUrl: 'https://news.google.com/rss/search?q=site:elpais.com/america+when:2d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.4, isPaywall: false },

  { outletName: 'OjoPúblico', logoSlug: '/logos/ojopublico.png', rssUrl: 'https://news.google.com/rss/search?q=site:ojo-publico.com+when:7d&hl=es-419&gl=PE&ceid=PE:es-419', defaultGeo: 'PERU', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.4, isPaywall: false },
  { outletName: 'Rumbo Minero', logoSlug: '/logos/rumbo-minero.png', rssUrl: 'https://www.rumbominero.com/feed/', defaultGeo: 'PERU', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.3, isPaywall: false },

  // PRENSA GLOBAL Y REGIONAL DE ÉLITE
  { outletName: 'The Economist (Finance)', logoSlug: '/logos/the-economist.svg', rssUrl: 'https://www.economist.com/finance-and-economics/rss.xml', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.9, isPaywall: true },
  { outletName: 'The Economist (Americas)', logoSlug: '/logos/the-economist.svg', rssUrl: 'https://www.economist.com/the-americas/rss.xml', defaultGeo: 'AMBOS', defaultCategory: 'POLITICA', lang: 'EN', priorityWeight: 1.8, isPaywall: true },
  { outletName: 'El País (Internacional)', logoSlug: '/logos/el-pais.svg', rssUrl: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/internacional/portada', defaultGeo: 'MUNDO', defaultCategory: 'POLITICA', lang: 'ES', priorityWeight: 1.7, isPaywall: true },
  { outletName: 'El País (Economía)', logoSlug: '/logos/el-pais.svg', rssUrl: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/economia/portada', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.6, isPaywall: true },
  { outletName: 'Financial Times', logoSlug: '/logos/ft.svg', rssUrl: 'https://www.ft.com/rss/home/international', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.8, isPaywall: true },
  { outletName: 'CNBC Markets', logoSlug: '/logos/cnbc.svg', rssUrl: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.5, isPaywall: false },
  { outletName: 'Diario Financiero (Chile)', logoSlug: '/logos/df-chile.png', rssUrl: 'https://www.df.cl/noticias/site/list/port/rss.xml', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.3, isPaywall: true },

  // TECNOLOGÍA INTEGRADA EN ECONOMÍA Y GEOPOLÍTICA
  { outletName: 'TechCrunch', logoSlug: '/logos/techcrunch.svg', rssUrl: 'https://techcrunch.com/feed/', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.4, isPaywall: false },
  { outletName: 'Ars Technica', logoSlug: '/logos/arstechnica.svg', rssUrl: 'https://feeds.arstechnica.com/arstechnica/index', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'EN', priorityWeight: 1.3, isPaywall: false },
  { outletName: 'Xataka', logoSlug: '/logos/xataka.png', rssUrl: 'https://www.xataka.com/feedburner.xml', defaultGeo: 'MUNDO', defaultCategory: 'ECONOMIA', lang: 'ES', priorityWeight: 1.2, isPaywall: false },

  // CULTURA, CINE Y MÚSICA GLOBAL
  { outletName: 'Variety', logoSlug: '/logos/variety.svg', rssUrl: 'https://variety.com/feed/', defaultGeo: 'MUNDO', defaultCategory: 'CULTURA', lang: 'EN', priorityWeight: 1.2, isPaywall: false },
  { outletName: 'Rolling Stone', logoSlug: '/logos/rolling-stone.svg', rssUrl: 'https://www.rollingstone.com/music/music-news/feed/', defaultGeo: 'MUNDO', defaultCategory: 'CULTURA', lang: 'EN', priorityWeight: 1.1, isPaywall: false }
];

// ---------------------------------------------------------------------------
// Lista Negra Estricta (MD #1 §3.2): se rechaza cualquier URL de estos dominios.
// ---------------------------------------------------------------------------
export const BLACKLISTED_DOMAINS = [
  'infobae.com',
  'trome.pe',
  'ojo.pe',
  'panamericana.pe',
  'latina.pe',
  'atv.pe',
  'americatv.com.pe',
  'elpopular.pe',
  'extra.com.pe',
] as const;

export function isBlacklistedUrl(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return true; // Una URL inválida nunca entra a la edición.
  }
  return BLACKLISTED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
