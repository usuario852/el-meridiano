'use client';
import Link from 'next/link';
import { useEffect } from 'react';

/** Si falla la lectura del archivo, el lector ve qué pasó y puede reintentar, no una pantalla en blanco. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="meridiano-shell py-16">
      <h1 className="m-0 font-head text-[32px] font-extrabold tracking-[-0.02em] text-ink">No pudimos cargar esta página</h1>
      <p className="mt-3 max-w-[56ch] text-[17px] text-ink-2">
        El archivo de noticias no respondió a tiempo. Suele resolverse en unos segundos.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={reset}
          className="pressable-editorial rounded-cap bg-ink px-6 py-2.5 font-head text-[14.5px] font-bold text-paper"
        >
          Reintentar
        </button>
        <Link href="/" className="pressable-editorial rounded-cap border border-rule-2 px-6 py-2.5 font-head text-[14.5px] font-bold text-ink">
          Ir a la portada
        </Link>
      </div>
      {error.digest ? <p className="num mt-6 text-[13px] text-muted">Referencia: {error.digest}</p> : null}
    </main>
  );
}
