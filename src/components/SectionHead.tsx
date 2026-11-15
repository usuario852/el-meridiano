import type { ReactNode } from 'react';

/** Cabecera de módulo de diario (prototipo v1.2 `.sect-h`): filete de 3px del color de la sección. */
export function SectionHead({ title, note, id }: { title: string; note?: ReactNode; id?: string }) {
  return (
    <div className="sect-h">
      <h2 id={id}>{title}</h2>
      {note ? <span>{note}</span> : null}
    </div>
  );
}
