import type { DossierCategory, HeadlineCognitiveFormat } from '@/types/meridiano';

/**
 * Los 12 bloques de la Calibración del Día 1 (MD #4 §5). Cada bloque marcado "Prioridad Alta" genera
 * eventos VOTE (+1) sintéticos sobre sus etiquetas canónicas, que decaen con el mismo λ que cualquier
 * evento real (ERRATA v1.1).
 */
export interface CalibrationBlock {
  id: string;
  label: string;
  category: DossierCategory;
  tags: string[];
}

export const CALIBRATION_BLOCKS: CalibrationBlock[] = [
  { id: 'banca', label: 'Banca Peruana (BCP, BBVA, Interbank, Scotiabank)', category: 'ECONOMIA', tags: ['BCP', 'BBVA', 'Interbank', 'Scotiabank', 'Banca'] },
  { id: 'bcrp', label: 'Política Monetaria (BCRP, Tasas, Inflación y Dólar)', category: 'ECONOMIA', tags: ['BCRP', 'Tasas', 'Inflación', 'Dólar'] },
  { id: 'wallstreet', label: 'Wall Street, FED y Mercados Globales', category: 'ECONOMIA', tags: ['FED', 'Wall Street', 'Mercados'] },
  { id: 'mineria', label: 'Minería, Cobre, Oro y Energía', category: 'ECONOMIA', tags: ['Minería', 'Cobre', 'Oro', 'Energía'] },
  { id: 'congreso', label: 'Congreso de la República, MEF y Leyes en Perú', category: 'POLITICA', tags: ['Congreso', 'MEF', 'Leyes'] },
  { id: 'geopolitica', label: 'Geopolítica (EE. UU., China, Europa, LatAm)', category: 'POLITICA', tags: ['EE. UU.', 'China', 'Europa', 'Latinoamérica', 'Geopolítica'] },
  { id: 'ia', label: 'Inteligencia Artificial, Semiconductores y Big Tech', category: 'ECONOMIA', tags: ['Inteligencia Artificial', 'Semiconductores', 'Big Tech'] },
  { id: 'alianza', label: 'Alianza Lima y Liga 1 Perú', category: 'DEPORTES', tags: ['Alianza Lima', 'Liga 1'] },
  { id: 'futbol', label: 'Fútbol Élite (Champions, Libertadores, Ligas Europeas)', category: 'DEPORTES', tags: ['Champions League', 'Copa Libertadores', 'Fútbol'] },
  { id: 'motor', label: 'Fórmula 1, UFC, NBA y Tenis', category: 'DEPORTES', tags: ['Fórmula 1', 'UFC', 'NBA', 'Tenis'] },
  { id: 'esports', label: 'Esports (League of Legends Worlds/MSI y CS2)', category: 'DEPORTES', tags: ['Esports', 'League of Legends', 'CS2'] },
  { id: 'cultura', label: 'Conciertos en Lima, Cine y Cultura', category: 'CULTURA', tags: ['Conciertos', 'Cine', 'Cultura'] },
];

/**
 * Paso 2: un mismo hecho HIPOTÉTICO redactado en los 3 formatos. Es un instrumento de preferencia,
 * no una noticia: la UI lo rotula como ejemplo y usa un "Banco X" ficticio.
 */
export const FORMAT_SAMPLES: Array<{ format: HeadlineCognitiveFormat; headline: string; hint: string }> = [
  { format: 'DATA_DRIVEN', headline: 'Utilidad trimestral del Banco X sube 11.4% y llega a S/ 1,520 millones', hint: 'Te atrae la cifra exacta' },
  { format: 'CONFLICT_DRIVEN', headline: 'Regulador y Banco X chocan por la nueva regla de provisiones', hint: 'Te atrae la tensión entre actores' },
  { format: 'STRATEGIC_ACTOR', headline: 'Presidente del Banco X anticipa expansión digital en regiones', hint: 'Te atrae la jugada de un actor clave' },
];
