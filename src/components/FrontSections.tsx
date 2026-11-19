'use client';
import type { DossierSemaform } from '@/types/meridiano';
import { FRONT_SECTIONS, sectionOf, type FrontLayout } from '@/lib/front-sections';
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

/** Primera nota ancha y el resto en pares (doc 08 §1.1); la última sin pareja también va ancha. */
function Grid({ items, shared }: { items: Item[]; shared: Shared }) {
  let col = 0;
  return (
    <div className="stories">
      {items.map((a, i) => {
        const lastAlone = i === items.length - 1 && col === 0;
        const wide = i === 0 || lastAlone;
        col = wide ? 0 : (col + 1) % 2;
        return (
          <DossierCard
            key={a.dossier.id}
            dossier={a.dossier}
            wide={wide}
            read={shared.readIds.has(a.dossier.id)}
            onOpen={shared.onOpen}
            focused={shared.focusedId === a.dossier.id}
            isBlindSpot={a.isBlindSpot}
            formatEmphasis={a.dossier.headlineFormat === shared.preferredFormat}
          />
        );
      })}
    </div>
  );
}

/** Secciones fijas y Breves debajo de las historias principales. */
export function FrontSections({ layout, ...shared }: { layout: FrontLayout<Item> } & Shared) {
  return (
    <>
      {layout.sections.map((s) => {
        const meta = FRONT_SECTIONS.find((x) => x.key === s.key)!;
        return (
          <section key={s.key} id={`seccion-${s.key.toLowerCase()}`} aria-label={meta.title} className={`front-section sec-${meta.color}`}>
            <header className="front-section-h">
              <h2>{meta.title}</h2>
              <span>
                {meta.note} · {s.items.length} {s.items.length === 1 ? 'nota' : 'notas'}
              </span>
            </header>
            <Grid items={s.items} shared={shared} />
          </section>
        );
      })}
      {layout.breves.length ? (
        <section id="seccion-breves" aria-label="Breves" className="front-section breves">
          <header className="front-section-h">
            <h2>Breves</h2>
            <span>{layout.breves.length} noticias en un párrafo</span>
          </header>
          <ol>
            {layout.breves.map(({ dossier: d }) => (
              <li key={d.id} className={`sec-${FRONT_SECTIONS.find((x) => x.key === sectionOf(d))?.color ?? d.category} ${shared.readIds.has(d.id) ? 'read' : ''}`} data-dossier-id={d.id}>
                <p className="breve-meta">
                  <span className="breve-sec">{FRONT_SECTIONS.find((x) => x.key === sectionOf(d))?.title ?? ''}</span>
                  <StoryTime dossier={d} className="card-time" />
                </p>
                <h3>
                  <button type="button" onClick={() => shared.onOpen(d)}>
                    {d.headlineEs}
                  </button>
                </h3>
                <p className="breve-text">{d.verifiedFactsParagraphsEs[0] ?? d.deckSummaryEs}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}
