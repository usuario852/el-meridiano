import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="meridiano-shell py-16">
      <h1 className="m-0 font-head text-[32px] font-extrabold tracking-[-0.02em] text-ink">Esta página no existe</h1>
      <p className="mt-3 max-w-[56ch] text-[17px] text-ink-2">
        El enlace puede estar incompleto o la nota se unió a otra más completa. Búscala por tema o por nombre.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/buscar" className="pressable-editorial rounded-cap bg-ink px-6 py-2.5 font-head text-[14.5px] font-bold text-paper">
          Buscar una noticia
        </Link>
        <Link href="/" className="pressable-editorial rounded-cap border border-rule-2 px-6 py-2.5 font-head text-[14.5px] font-bold text-ink">
          Ir a la portada
        </Link>
      </div>
    </main>
  );
}
