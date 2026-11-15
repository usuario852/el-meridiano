'use client';
import type { MarketAssetQuote } from '@/types/meridiano';
import { useTerminal } from '@/components/TerminalContext';
import { changeArrow, changeTone, fmtPrice, fmtSignedPercent } from '@/lib/format';

const GROUPS: Array<{ label: string; categories: MarketAssetQuote['category'][] }> = [
  { label: 'Divisas BCRP', categories: ['FX'] },
  { label: 'Bolsas y Bonos', categories: ['INDEX_PERU', 'INDEX_US', 'BONDS_MACRO'] },
  { label: 'Metales', categories: ['METALS'] },
  { label: 'Energía y Agro', categories: ['ENERGY', 'AGRI'] },
  { label: 'Cripto', categories: ['CRYPTO'] },
];

/** Tabla de Commodities, Bolsas y Cripto (MD #2 §4.1, Módulo 3): filas de 36px, clic → gráfico en 0ms. */
export function MarketAssetsTable({ assets }: { assets: MarketAssetQuote[] }) {
  const { selection, select } = useTerminal();
  return (
    <section aria-label="Commodities, bolsas y cripto" className="border border-rule bg-surface">
      <h2 className="type-kicker border-b-2 border-rule-heavy px-3 py-2 text-ink">Mercados · Commodities · Cripto</h2>
      <table className="type-data w-full table-fixed border-collapse text-[11px] min-[360px]:text-[12.5px]">
        <colgroup>
          <col className="w-[42%]" />
          <col className="w-[31%]" />
          <col className="w-[27%]" />
        </colgroup>
        {GROUPS.map((group) => {
          const rows = assets.filter((a) => group.categories.includes(a.category));
          if (!rows.length) return null;
          return (
            <tbody key={group.label}>
              <tr className="h-7 border-b border-rule-medium">
                <th colSpan={3} className="type-kicker px-2 text-left text-[10px] text-ink-muted">
                  {group.label}
                </th>
              </tr>
              {rows.map((a) => {
                const selected = selection.kind === 'ASSET' && selection.symbol === a.symbol;
                return (
                  <tr
                    key={a.symbol}
                    onClick={() => select({ kind: 'ASSET', symbol: a.symbol })}
                    aria-selected={selected}
                    className={`h-9 cursor-pointer border-b border-rule ${selected ? 'bg-surface-hover' : 'hover:bg-surface-hover'}`}
                  >
                    <td className="truncate pl-2 font-[family-name:var(--font-ui)] text-[11.5px] font-semibold text-ink" title={a.name}>
                      {a.name.replace(/\s*\(.*\)$/, '')}
                    </td>
                    <td className="px-[3px] text-right whitespace-nowrap">{fmtPrice(a.price, a.unit)}</td>
                    <td className={`pr-2 pl-[3px] text-right whitespace-nowrap ${changeTone(a.changePercent)}`}>
                      {changeArrow(a.changePercent)} {fmtSignedPercent(a.changePercent)}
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
