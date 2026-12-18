'use client';
import Link from 'next/link';
import type { DossierSemaform } from '@/types/meridiano';
import { FRONT_SECTIONS, sectionOf, type FrontLayout } from '@/lib/front-sections';
import { stripInlineMarkdown } from '@/lib/labels';
import { DossierCard } from '@/components/DossierCard';
import { StoryTime } from '@/components/StoryByline';

interface Item {
  dossier: DossierSemaform;
  isBlindSpot: boolean;
}

interface Shared {
  readIds: Set<string>;
  focusedId: string | null;
  preferredFormat: string | null;
  onOpen: (d: DossierSemaform) => void;
}

/** Retícula editorial de ancho completo (3 col escritorio, 2 tablet, 1 móvil); usa ancha solo si equilibra la fila sin huérfanas. */
function SectionGrid({ items, shared }: { items: Item[]; shared: Shared }) {
  const useWideLead = items.length >= 2 && (items.length + 1) % 3 === 0;
  return (
    <div className="portal-grid">
      {items.map((a, i) => (
        <DossierCard
          key={a.dossier.id}
          dossier={a.dossier}
          wide={i === 0 && useWideLead}
          read={shared.readIds.has(a.dossier.id)}
          onOpen={shared.onOpen}
          focused={shared.focusedId === a.dossier.id}
          isBlindSpot={a.isBlindSpot}
          formatEmphasis={a.dossier.headlineFormat === shared.preferredFormat}
        />
      ))}
    </div>
  );
}

/** Secciones fijas (con enlace a su página dedicada) y Breves a todo el ancho debajo de la portada. */
export function FrontSections({ layout, ...shared }: { layout: FrontLayout<Item> } & Shared) {
  return (
    <>
      {layout.sections.map((s) => {
        const meta = FRONT_SECTIONS.find((x) => x.key === s.key)!;
        return (
          <section key={s.key} id={`seccion-${s.key.toLowerCase()}`} aria-label={meta.title} className={`front-section sec-${meta.color}`}>
            <header className="front-section-h">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h2>
                  <Link href={`/seccion/${meta.slug}`} className="text-ink no-underline hover:underline">
                    {meta.title}
                  </Link>
                </h2>
                <span>
                  {meta.note} · {s.items.length} {s.items.length === 1 ? 'nota' : 'notas'}
                </span>
              </div>
              <Link href={`/seccion/${meta.slug}`} className="font-head text-[13.5px] font-bold text-sec whitespace-nowrap hover:underline">
                <span className="max-[600px]:hidden">Ver más en {meta.title} →</span>
                <span className="hidden max-[600px]:inline">Ver sección →</span>
              </Link>
            </header>
            <SectionGrid items={s.items} shared={shared} />
          </section>
        );
      })}
      {layout.breves.length ? (
        <section id="seccion-breves" aria-label="Breves" className="front-section breves">
          <header className="front-section-h">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2>Breves</h2>
              <span>{layout.breves.length} noticias rápidas</span>
            </div>
            <Link href="/en-vivo" className="font-head text-[13.5px] font-bold text-eco whitespace-nowrap hover:underline">
              Ver hilo En vivo →
            </Link>
          </header>
          <ol>
            {layout.breves.map(({ dossier: d }) => (
              <li
                key={d.id}
                className={`sec-${FRONT_SECTIONS.find((x) => x.key === sectionOf(d))?.color ?? d.category} ${shared.readIds.has(d.id) ? 'read' : ''}`}
                data-dossier-id={d.id}
              >
                <p className="breve-meta">
                  <span className="breve-sec">{FRONT_SECTIONS.find((x) => x.key === sectionOf(d))?.title ?? ''}</span>
                  <StoryTime dossier={d} className="card-time" />
                </p>
                <h3>
                  <button type="button" onClick={() => shared.onOpen(d)}>
                    {d.headlineEs}
                  </button>
                </h3>
                <p className="breve-text">{stripInlineMarkdown(d.verifiedFactsParagraphsEs[0] ?? d.deckSummaryEs)}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}
