import Link from 'next/link';

const NAV_LINKS: Array<{ href: string; label: string; key: string }> = [
  { href: '/', label: 'Portada', key: 'portada' },
  { href: '/en-vivo', label: 'En vivo', key: 'en-vivo' },
  { href: '/seccion/peru', label: 'Perú', key: 'peru' },
  { href: '/seccion/economia', label: 'Economía', key: 'economia' },
  { href: '/seccion/mercados', label: 'Mercados', key: 'mercados' },
  { href: '/seccion/latam', label: 'América Latina', key: 'latam' },
  { href: '/seccion/mundo', label: 'Mundo', key: 'mundo' },
  { href: '/seccion/tecnologia', label: 'Tecnología', key: 'tecnologia' },
  { href: '/seccion/ciencia', label: 'Ciencia y salud', key: 'ciencia' },
  { href: '/seccion/deportes', label: 'Deportes', key: 'deportes' },
  { href: '/seccion/cultura', label: 'Cultura', key: 'cultura' },
];

/** Cabecera editorial compartida para secciones, /en-vivo, /noticia, /tema y /buscar. */
export function PortalHeader({
  activeKey,
  title,
  subtitle,
  color = 'ECONOMIA',
}: {
  activeKey?: string;
  title?: string;
  subtitle?: string;
  color?: 'ECONOMIA' | 'POLITICA' | 'DEPORTES' | 'CULTURA';
}) {
  return (
    <header className="mx-auto max-w-[1480px] px-8 max-[860px]:px-[18px]">
      <div className="flex items-center justify-between gap-3 border-b border-rule py-2.5 text-[13.5px] text-ink-2">
        <Link href="/" className="font-head text-[24px] leading-none font-extrabold tracking-[-0.04em] text-ink no-underline">
          El Meridiano<span className="text-eco">.</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link href="/buscar" className="pressable-editorial inline-flex items-center gap-1.5 rounded-cap border border-rule-2 px-3 py-1 font-head text-[13px] font-semibold text-ink hover:bg-box">
            Buscar en archivo
          </Link>
          <Link href="/hemeroteca" className="pressable-editorial inline-flex items-center gap-1.5 rounded-cap px-2.5 py-1 font-head text-[13px] font-semibold text-ink hover:bg-box">
            Hemeroteca
          </Link>
        </div>
      </div>

      <nav aria-label="Secciones de El Meridiano" className="fade-edge flex items-center gap-0.5 overflow-x-auto border-b-[3px] border-rule-strong pr-4">
        {NAV_LINKS.map((item) => {
          const isActive = activeKey === item.key;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`instant whitespace-nowrap border-b-4 px-2 pt-2.5 pb-2 font-head text-[13.5px] font-semibold ${
                isActive ? 'border-eco text-ink' : 'border-transparent text-ink-2 hover:text-ink'
              }`}
            >
              {item.key === 'en-vivo' ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-eco" aria-hidden="true" />
                  {item.label}
                </span>
              ) : (
                item.label
              )}
            </Link>
          );
        })}
      </nav>

      {title ? (
        <div className={`sec-${color} border-b border-rule pt-5 pb-4`}>
          <h1 className="m-0 font-head text-[clamp(1.85rem,1rem+2vw,2.75rem)] leading-[1.06] font-extrabold tracking-[-0.03em] text-ink">
            {title}
          </h1>
          {subtitle ? <p className="mt-1.5 mb-0 text-[16.5px] leading-[1.45] text-ink-2">{subtitle}</p> : null}
        </div>
      ) : null}
    </header>
  );
}
