'use client';
import type { MarketAssetQuote } from '@/types/meridiano';
import { useTerminal } from '@/components/TerminalContext';
import { SectionHead } from '@/components/SectionHead';
import { changeArrow, changeTone, fmtPrice, fmtSignedPercent } from '@/lib/format';

const GROUPS: Array<{ label: string; categories: MarketAssetQuote['category'][] }> = [
  { label: 'Divisas BCRP', categories: ['FX'] },
  { label: 'Bolsas y bonos', categories: ['INDEX_PERU', 'INDEX_US', 'BONDS_MACRO'] },
  { label: 'Metales', categories: ['METALS'] },
  { label: 'Energía y agro', categories: ['ENERGY', 'AGRI'] },
  { label: 'Cripto', categories: ['CRYPTO'] },
];

/** Divisas, metales y cripto (MD #2 §4.1, prototipo v1.2): tocar una fila la grafica en 0 ms. */
export function MarketAssetsTable({ assets }: { assets: MarketAssetQuote[] }) {
  const { selection, select } = useTerminal();
  return (
    <section aria-label="Divisas, metales y cripto" className="sect sec-ECONOMIA">
      <SectionHead title="Divisas, metales y cripto" note="Toca para graficar" />
      <table className="tbl assets table-fixed">
        <colgroup>
          <col />
          <col className="w-[34%]" />
          <col className="w-[27%]" />
        </colgroup>
        <thead>
          <tr>
            <th>Activo</th>
            <th className="r">Precio</th>
            <th className="r">Día</th>
          </tr>
        </thead>
        {GROUPS.map((group) => {
          const rows = assets.filter((a) => group.categories.includes(a.category));
          if (!rows.length) return null;
          return (
            <tbody key={group.label}>
              <tr>
                <th colSpan={3} className="pt-2" scope="colgroup">
                  {group.label}
                </th>
              </tr>
              {rows.map((a) => {
                const selected = selection.kind === 'ASSET' && selection.symbol === a.symbol;
                return (
                  <tr key={a.symbol} className={selected ? 'sel' : undefined} onClick={() => select({ kind: 'ASSET', symbol: a.symbol })}>
                    <td className="truncate">
                      <button type="button" aria-pressed={selected} className="max-w-full truncate text-left font-semibold" title={a.name}>
                        {a.name.replace(/\s*\(.*\)$/, '')}
                      </button>
                    </td>
                    <td className="r num whitespace-nowrap">{fmtPrice(a.price, a.unit)}</td>
                    <td className={`r num whitespace-nowrap ${changeTone(a.changePercent)}`}>
                      {changeArrow(a.changePercent)} {fmtSignedPercent(a.changePercent).replace('+', '')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </section>
  );
}
