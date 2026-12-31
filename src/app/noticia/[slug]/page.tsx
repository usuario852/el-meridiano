import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PortalHeader } from '@/components/PortalHeader';
import { DossierMedia } from '@/components/DossierMedia';
import { ArticleActions } from '@/components/ArticleActions';
import { KeyFacts, StoryByline, UpdateNote } from '@/components/StoryByline';
import { loadDossierBySlugOrId } from '@/lib/edition-loader';
import { CATEGORY_LABEL, GEO_LABEL, cleanOutletName, outletsOf, sourcesCountLabel } from '@/lib/labels';
import { keepFigureTogether } from '@/lib/format';
import { dossierSlug } from '@/lib/dossier-basics';

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const found = await loadDossierBySlugOrId(slug);
  if (!found) return { title: 'Noticia no encontrada — El Meridiano' };
  const { dossier } = found;
  const img = dossier.mediaAsset.assetType === 'REAL_PRESS_PHOTO' ? dossier.mediaAsset.imageUrl : undefined;
  return {
    title: `${dossier.headlineEs} — El Meridiano`,
    description: dossier.deckSummaryEs,
    openGraph: {
      title: dossier.headlineEs,
      description: dossier.deckSummaryEs,
      type: 'article',
      publishedTime: dossier.firstReportedAt,
      images: img ? [{ url: img }] : undefined,
    },
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await loadDossierBySlugOrId(slug);
  if (!found) notFound();
  const { dossier, related } = found;
  const outlets = outletsOf(dossier);
  const isDebate = dossier.counterweightType === 'STEELMAN_DEBATE' && Boolean(dossier.steelmanDebate);

  return (
    <>
      <PortalHeader color={dossier.category} />
      <main className="meridiano-shell pt-6 pb-16">
        <article className={`sec-${dossier.category} mx-auto max-w-[780px]`}>
          <UpdateNote dossier={dossier} />
          <div className="sobrelinea">
            <span>
              {CATEGORY_LABEL[dossier.category]} · {GEO_LABEL[dossier.geography]}
            </span>
            <span className="src-n">· {sourcesCountLabel(outlets.length)}</span>
            <span className="src-n">· Edición {dossier.editionDate}</span>
          </div>

          <h1 className="m-0 font-head text-[clamp(2rem,1rem+2.5vw,3.1rem)] leading-[1.05] font-extrabold tracking-[-0.03em] text-ink">
            {dossier.headlineEs}
          </h1>
          <p className="standfirst mt-3">{dossier.deckSummaryEs}</p>
          <StoryByline dossier={dossier} />
          <ArticleActions dossierId={dossier.id} title={dossier.headlineEs} />

          <div className="my-5">
            <DossierMedia dossier={dossier} variant="drawer" />
          </div>

          <KeyFacts dossier={dossier} />

          {dossier.keyFiguresGrid.length ? (
            <div className="figrow my-5">
              {dossier.keyFiguresGrid.slice(0, 3).map((k) => (
                <div key={k.label}>
                  <span className="v">{keepFigureTogether(k.value)}</span>
                  <span className="l">{k.label}</span>
                  <span className="c">{k.deltaOrContext}</span>
                </div>
              ))}
            </div>
          ) : null}

          <section aria-label="La nota completa" className="facts space-y-4 text-[18px] leading-[1.68] text-ink">
            {dossier.verifiedFactsParagraphsEs.map((p, i) => (
              <p key={i} className="m-0">
                {p}
              </p>
            ))}
          </section>

          {dossier.quotes.length ? (
            <section aria-label="Quién lo dijo" className="mt-8 border-t-[3px] border-rule-strong pt-4">
              <h2 className="m-0 mb-4 font-head text-[19px] font-extrabold text-ink">Quién lo dijo</h2>
              <div className="space-y-5">
                {dossier.quotes.map((q, i) => (
                  <blockquote key={i} className="m-0 border-l-[3px] border-sec bg-paper-hi py-2.5 pr-4 pl-4">
                    <p className="m-0 font-head text-[19px] leading-[1.35] text-ink">“{q.quoteEs}”</p>
                    <footer className="mt-2 text-[14px] text-muted">
                      <b className="text-ink">{q.speakerName}</b>, {q.speakerRole} · citado por {cleanOutletName(q.sourceOutlet)}
                    </footer>
                  </blockquote>
                ))}
              </div>
            </section>
          ) : null}

          {isDebate && dossier.steelmanDebate ? (
            <section aria-label="Las dos posturas" className="mt-8 border-t-[3px] border-rule-strong pt-4">
              <h2 className="m-0 mb-2 font-head text-[19px] font-extrabold text-ink">El contrapeso empírico: las dos posturas</h2>
              <p className="mt-0 mb-4 text-[14.5px] text-muted">El mejor argumento técnico de cada lado, respaldado con datos.</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[dossier.steelmanDebate.thesisA, dossier.steelmanDebate.thesisB].map((t, i) => (
                  <div key={i} className="border-t-[3px] border-sec bg-box p-4">
                    <h3 className="m-0 font-head text-[17px] leading-[1.2] font-bold text-ink">{t.thesisTitle}</h3>
                    <p className="mt-2 mb-2 text-[15.5px] leading-[1.5] text-ink-2">{t.coreArgumentEs}</p>
                    <p className="m-0 text-[13.5px] text-ink">
                      <b>Dato:</b> {t.empiricalBackingData}
                    </p>
                    {t.referenceSchoolOrSource ? <p className="mt-1 mb-0 text-[12.5px] text-muted">{t.referenceSchoolOrSource}</p> : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {dossier.tags.length ? (
            <section aria-label="Temas relacionados" className="mt-8 border-t border-rule pt-4">
              <p className="mt-0 mb-2 font-head text-[12.5px] font-bold tracking-[0.04em] text-muted uppercase">Seguir este tema en la hemeroteca</p>
              <div className="flex flex-wrap gap-2">
                {dossier.tags.map((tag) => (
                  <Link
                    key={tag}
                    href={`/tema/${encodeURIComponent(tag)}`}
                    className="rounded-cap border border-rule-2 px-3 py-1 font-head text-[13.5px] font-semibold text-ink hover:bg-box"
                  >
                    {tag} →
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section aria-label="Las fuentes originales" className="mt-8 border-t-[3px] border-rule-strong pt-4">
            <h2 className="m-0 mb-3 font-head text-[19px] font-extrabold text-ink">Fuentes originales verificadas</h2>
            <ul className="m-0 list-none divide-y divide-rule p-0">
              {dossier.sourceMatrix.map((s) => (
                <li key={s.url} className="py-3">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-head text-[16px] font-bold text-ink underline decoration-rule-2 underline-offset-4 hover:decoration-ink">
                    {cleanOutletName(s.outletName)}: {s.originalHeadline} ↗
                  </a>
                  <p className="mt-1 mb-0 text-[14px] text-ink-2">{s.angleSummaryEs}</p>
                  <p className="mt-1 mb-0 text-[12.5px] text-muted">
                    {s.publishedAtLima} · {s.originalLanguage === 'EN' ? 'En inglés' : s.originalLanguage === 'PT' ? 'En portugués' : 'En español'} ·{' '}
                    {s.isPaywall ? 'con suscripción' : 'acceso libre'}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </article>

        {related.length ? (
          <section aria-label="Más noticias relacionadas" className="mx-auto mt-12 max-w-[1080px] border-t-[3px] border-rule-strong pt-5">
            <h2 className="m-0 mb-4 font-head text-[22px] font-extrabold text-ink">Más en {CATEGORY_LABEL[dossier.category]}</h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((r) => (
                <article key={r.id} className="border-t border-rule pt-3">
                  <p className="m-0 font-head text-[12.5px] font-bold text-muted">{r.editionDate}</p>
                  <h3 className="mt-1 mb-1.5 font-head text-[18px] leading-[1.18] font-bold">
                    <Link href={`/noticia/${r.slug ?? dossierSlug(r.headlineEs, r.id)}`} className="text-ink hover:underline">
                      {r.headlineEs}
                    </Link>
                  </h3>
                  <p className="m-0 line-clamp-3 text-[14.5px] leading-[1.45] text-ink-2">{r.deckSummaryEs}</p>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </>
  );
}
