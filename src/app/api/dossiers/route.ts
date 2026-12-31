import { NextResponse } from 'next/server';
import { loadDossiersByIds, loadDossiersFeed, PORTAL_SECTIONS, type PortalSectionSlug } from '@/lib/edition-loader';

/**
 * GET /api/dossiers — Paginación multi-día, secciones, temas, /en-vivo y búsqueda en toda la Hemeroteca.
 * Solo lectura sobre tablas editoriales públicas (RLS `anon`).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawSection = searchParams.get('section')?.toLowerCase() ?? '';
  const section = rawSection in PORTAL_SECTIONS ? (rawSection as PortalSectionSlug) : undefined;
  const query = searchParams.get('q')?.slice(0, 120) ?? undefined;
  const tag = searchParams.get('tag')?.slice(0, 80) ?? undefined;
  const rawTerms = searchParams.get('terms')?.slice(0, 400) ?? '';
  const terms = rawTerms ? rawTerms.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 20) : undefined;
  const normasOnly = searchParams.get('normas') === '1';
  const mode = searchParams.get('mode') === 'live' ? 'live' : 'recent';
  const excludeEditionDate = /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get('excludeDate') ?? '') ? searchParams.get('excludeDate')! : undefined;
  const offset = Math.max(0, Number.parseInt(searchParams.get('offset') ?? '0', 10) || 0);
  const limit = Math.min(48, Math.max(1, Number.parseInt(searchParams.get('limit') ?? '20', 10) || 20));

  const id = searchParams.get('id');

  try {
    if (id) {
      return NextResponse.json({ items: await loadDossiersByIds([id]), hasMore: false }, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } });
    }
    const result = await loadDossiersFeed({ section, query, tag, terms, normasOnly, mode, excludeEditionDate, offset, limit });
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' },
    });
  } catch (err) {
    console.error('[api/dossiers]', err);
    return NextResponse.json({ error: 'No se pudo leer el archivo. Intenta de nuevo.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
