/**
 * Filtros de texto para PostgREST sobre `dossiers`: índice de texto completo en español (`search_tsv`)
 * más etiquetas exactas. Son funciones puras para poder probarlas sin base de datos.
 */

export const foldText = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

/** Etiquetas tan amplias que no relacionan dos notas entre sí. */
export const GENERIC_TAGS = new Set(
  ['Perú', 'Lima', 'Mundo', 'Economía', 'Política', 'Deportes', 'Cultura', 'Fútbol', 'Mercados', 'Tecnología', 'Estados Unidos', 'Congreso', 'Gobierno', 'Seguridad', 'Salud', 'Justicia', 'América Latina', '2026', '2027'].map(foldText),
);

/** Quita lo que rompería la sintaxis de `or=(…)` de PostgREST o la de una búsqueda entre comillas. */
const plain = (s: string): string =>
  s
    .replace(/["\\(){}*%,:&|!<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const quoted = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const tagClause = (value: string): string => `tags.cs.${quoted(`{"${value}"}`)}`;

/** Búsqueda libre: todas las palabras en titular o bajada, o una etiqueta idéntica. `null` si no queda texto. */
export function searchFilter(query: string): string | null {
  const text = plain(query);
  if (!/[\p{L}\p{N}]/u.test(text)) return null;
  const clauses = [`search_tsv.wfts(spanish).${quoted(text)}`, tagClause(text)];
  // Con una sola palabra se acepta también el comienzo («alianz» encuentra «Alianza Lima»).
  if (/^[\p{L}\p{N}]{4,}$/u.test(text)) clauses.push(`headline_es.ilike.${quoted(`%${text}%`)}`);
  return clauses.join(',');
}

/** Cualquiera de los temas dados, como frase en el texto o como etiqueta. */
export function anyOfFilter(topics: string[]): string | null {
  const clauses = topics
    .map(plain)
    .filter((t) => /[\p{L}\p{N}]/u.test(t))
    .flatMap((t) => [`search_tsv.phfts(spanish).${quoted(t)}`, tagClause(t)]);
  return clauses.length ? clauses.join(',') : null;
}

/** Candidatas a /normas; la regla fina vive en `isNormaLegalDossier`. */
export const NORMAS_FILTER = [
  ...['decreto', 'resolución', 'ley', 'norma legal', 'reglamento'].map((t) => `search_tsv.phfts(spanish).${quoted(t)}`),
  ...['Normas legales', 'El Peruano', 'Decreto Supremo', 'Decreto Legislativo', 'Decreto de Urgencia'].map(tagClause),
].join(',');
