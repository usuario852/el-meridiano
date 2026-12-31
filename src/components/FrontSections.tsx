'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { DossierSemaform } from '@/types/meridiano';
import { FRONT_SECTIONS, sectionOf, type FrontLayout } from '@/lib/front-sections';
import { stripInlineMarkdown } from '@/lib/labels';
import { DossierCard } from '@/components/DossierCard';
import { SectionHead } from '@/components/SectionHead';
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

const sectionMeta = (d: DossierSemaform) => FRONT_SECTIONS.find((x) => x.key === sectionOf(d));

function Breve({ dossier: d, read, onOpen, className = '' }: { dossier: DossierSemaform; read: boolean; onOpen: (d: DossierSemaform) => void; className?: string }) {
  const meta = sectionMeta(d);
  return (
    <li className={`sec-${meta?.color ?? d.category} ${read ? 'read' : ''} ${className}`} data-dossier-id={d.id}>
      <p className="breve-meta">
        <span className="breve-sec">{meta?.title ?? ''}</span>
        <StoryTime dossier={d} className="card-time" />
      </p>
      <h3>
        <button type="button" onClick={() => onOpen(d)}>
          {d.headlineEs}
        </button>
      </h3>
      <p className="breve-text">{stripInlineMarkdown(d.verifiedFactsParagraphsEs[0] ?? d.deckSummaryEs)}</p>
    </li>
  );
}

/** Columna de breves que completa los laterales de la portada (solo escritorio ancho). */
export function BrevesRail({ title, items, readIds, onOpen }: { title: string; items: Item[]; readIds: Set<string>; onOpen: (d: DossierSemaform) => void }) {
  if (items.length < 3) return null;
  return (
    <section aria-label={title} className="sect breves breves-rail">
      <SectionHead title={title} />
      <ol>
        {items.map(({ dossier: d }) => (
          <Breve key={d.id} dossier={d} read={readIds.has(d.id)} onOpen={onOpen} />
        ))}
      </ol>
    </section>
  );
}

/** Doc 08 §1: 20–25 breves a la vista; el resto se despliega si el lector lo pide. */
const BREVES_VISIBLE = 24;

function BrevesList({ items, railIds, shared }: { items: Item[]; railIds: Set<string>; shared: Shared }) {
  const [all, setAll] = useState(false);
  const rendered = all ? items : items.slice(0, BREVES_VISIBLE + railIds.size);
  return (
    <section id="seccion-breves" aria-label="Breves" className="front-section breves">
      <header className="front-section-h">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2>Breves</h2>
          <span>
            {items.length} {items.length === 1 ? 'noticia rápida' : 'noticias rápidas'}
          </span>
        </div>
        <Link href="/en-vivo" className="font-head text-[13.5px] font-bold text-eco whitespace-nowrap hover:underline">
          Ver todas por hora →
        </Link>
      </header>
      <ol className={all ? undefined : 'is-collapsed'}>
        {rendered.map(({ dossier: d }) => (
          <Breve key={d.id} dossier={d} read={shared.readIds.has(d.id)} onOpen={shared.onOpen} className={railIds.has(d.id) ? 'in-rail' : ''} />
        ))}
      </ol>
      {!all && items.length > BREVES_VISIBLE ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="pressable-editorial mt-3 min-h-10 rounded-cap border border-rule-2 px-5 py-2 font-head text-[14.5px] font-bold text-ink"
        >
          Ver las {items.length} breves
        </button>
      ) : null}
    </section>
  );
}

/** Secciones fijas (con enlace a su página dedicada) y Breves a todo el ancho debajo de la portada. */
export function FrontSections({ layout, railIds, ...shared }: { layout: FrontLayout<Item>; railIds: Set<string> } & Shared) {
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
                  {meta.note}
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
      {layout.breves.length ? <BrevesList items={layout.breves} railIds={railIds} shared={shared} /> : null}
    </>
  );
}
