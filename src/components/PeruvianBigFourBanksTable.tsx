'use client';
import { useState } from 'react';
import type { PeruvianBankCard } from '@/types/meridiano';
import { useTerminal } from '@/components/TerminalContext';
import { changeArrow, changeTone, fmtNumber, fmtSignedPercent } from '@/lib/format';

type Tab = 'COTIZACION' | 'SBS';

const dash = <span className="text-ink-muted">—</span>;
const pct = (v: number | null, decimals = 2) => (v == null ? dash : `${fmtNumber(v, decimals)}%`);

const SHORT_NAME: Record<PeruvianBankCard['bankCode'], string> = {
  BCP: 'BCP',
  BBVA: 'BBVA',
  INTERBANK: 'Interbank',
  SCOTIABANK: 'Scotiabank',
};

function BankName({ bank }: { bank: PeruvianBankCard }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={bank.displayName}>
      <img src={bank.logoPath} alt="" className="h-3.5 w-5 shrink-0 object-contain" />
      <span className="truncate font-[family-name:var(--font-ui)] text-[11px] font-semibold tracking-tight text-ink">{SHORT_NAME[bank.bankCode]}</span>
    </span>
  );
}

function isRecentFiling(date: string): boolean {
  const t = Date.parse(date);
  return Number.isFinite(t) && Date.now() - t <= 48 * 3_600_000;
}

/**
 * Radar de los 4 Grandes Bancos Peruanos (MD #3 §4.2): filas de 36px, Geist Mono tabular, dos
 * pestañas de 0ms. ERRATA v1.1: BBVA Perú y Scotiabank Perú no cotizan en NYSE → celda "—" con la
 * matriz en gris; variación y múltiplos siempre sobre la BVL.
 */
export function PeruvianBigFourBanksTable({ banks, sbsAsOf }: { banks: PeruvianBankCard[]; sbsAsOf?: string | null }) {
  const [tab, setTab] = useState<Tab>('COTIZACION');
  const { selection, select } = useTerminal();
  const filings = banks.filter((b) => b.latestSmvFiling && isRecentFiling(b.latestSmvFiling.date));
  const anyStale = banks.some((b) => b.isStaleFallback);

  return (
    <section data-testid="peruvian-banks-table" aria-label="Los 4 grandes bancos peruanos" className="border border-rule bg-surface">
      <header className="border-b-2 border-rule-heavy px-3 pt-2.5">
        <h2 className="type-kicker text-ink">Los 4 Grandes Bancos · Perú</h2>
        <div role="tablist" className="mt-2 flex">
          {(
            [
              ['COTIZACION', '1. Cotización y Múltiplos'],
              ['SBS', '2. Tasas SBS'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              type="button"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`instant type-kicker -mb-px border-b-2 px-2 py-1.5 ${tab === key ? 'border-crimson text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div>
        <table className="type-data w-full table-fixed border-collapse text-[11.5px]">
          {tab === 'COTIZACION' ? (
            <colgroup>
              <col className="w-[27%]" />
              <col className="w-[15%]" />
              <col className="w-[14%]" />
              <col className="w-[18%]" />
              <col className="w-[14%]" />
              <col className="w-[12%]" />
            </colgroup>
          ) : (
            <colgroup>
              <col className="w-[29%]" />
              <col className="w-[18%]" />
              <col className="w-[18%]" />
              <col className="w-[18%]" />
              <col className="w-[17%]" />
            </colgroup>
          )}
          <thead>
            {tab === 'COTIZACION' ? (
              <tr className="h-8 border-b border-rule-medium text-left text-[10.5px] text-ink-muted">
                <th className="pl-2.5 font-medium">Banco</th>
                <th className="px-1 text-right font-medium">NYSE $</th>
                <th className="px-1 text-right font-medium">BVL S/</th>
                <th className="px-1 text-right font-medium">Var.</th>
                <th className="pr-1 pl-2 text-right font-medium">P/E</th>
                <th className="pr-2.5 pl-1 text-right font-medium">Div.</th>
              </tr>
            ) : (
              <tr className="h-8 border-b border-rule-medium text-left text-[10.5px] text-ink-muted">
                <th className="pl-2.5 font-medium">Banco</th>
                <th className="px-1 text-right font-medium">DPF S/</th>
                <th className="px-1 text-right font-medium">DPF US$</th>
                <th className="px-1 text-right font-medium">Hipot.</th>
                <th className="pr-2.5 pl-1 text-right font-medium">ROE</th>
              </tr>
            )}
          </thead>
          <tbody>
            {banks.map((bank) => {
              const selected = selection.kind === 'BANK' && selection.bankCode === bank.bankCode;
              return (
                <tr
                  key={bank.bankCode}
                  onClick={() => select({ kind: 'BANK', bankCode: bank.bankCode })}
                  aria-selected={selected}
                  className={`h-9 cursor-pointer border-b border-rule last:border-b-0 ${selected ? 'bg-surface-hover' : 'hover:bg-surface-hover'}`}
                >
                  <td className="pl-2.5">
                    <BankName bank={bank} />
                  </td>
                  {tab === 'COTIZACION' ? (
                    <>
                      <td className="px-1 text-right whitespace-nowrap">
                        {bank.nyseIsParentCompany || bank.nysePriceUsd == null ? (
                          <span className="text-ink-muted" title={`Sin ADR propio en NYSE. Matriz: ${bank.nyseTicker ?? '—'}`}>
                            —
                          </span>
                        ) : (
                          fmtNumber(bank.nysePriceUsd)
                        )}
                      </td>
                      <td className="px-1 text-right whitespace-nowrap">
                        {fmtNumber(bank.bvlPricePen, bank.bvlPricePen >= 100 ? 1 : 2)}
                        {bank.isStaleFallback ? <sup className="text-amber">†</sup> : null}
                      </td>
                      <td className={`px-1 text-right whitespace-nowrap ${changeTone(bank.bvlChangePercent)}`}>
                        {changeArrow(bank.bvlChangePercent)}
                        {fmtSignedPercent(bank.bvlChangePercent)}
                      </td>
                      <td className="pr-1 pl-2 text-right">{bank.peRatio == null ? dash : `${fmtNumber(bank.peRatio, 1)}x`}</td>
                      <td className="pr-2.5 pl-1 text-right">{pct(bank.dividendYieldPercent, 1)}</td>
                    </>
                  ) : (
                    <>
                      <td className="px-1 text-right">{pct(bank.sbsRates.termDepositPen360d)}</td>
                      <td className="px-1 text-right">{pct(bank.sbsRates.termDepositUsd360d)}</td>
                      <td className="px-1 text-right">{pct(bank.sbsRates.mortgageAvgPen)}</td>
                      <td className="pr-2.5 pl-1 text-right">{pct(bank.roePercent, 1)}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer className="type-meta space-y-0.5 border-t border-rule px-3 py-2 text-[10.5px]">
        {tab === 'COTIZACION' ? (
          <>
            <p>NYSE: BAP = Credicorp (holding), IFS = Intercorp. BVL: CREDITC1, BBVAC1, IFS (US$ → S/ a TC BCRP), SCOTIAC1. Var. y múltiplos sobre BVL.</p>
            {banks.some((b) => b.nyseIsParentCompany && b.nysePriceUsd != null) ? (
              <p>
                — Sin ADR propio en NYSE. MATRIZ:{' '}
                {banks
                  .filter((b) => b.nyseIsParentCompany && b.nysePriceUsd != null)
                  .map((b) => `${b.nyseTicker} US$ ${fmtNumber(b.nysePriceUsd!)}`)
                  .join(' · ')}
              </p>
            ) : null}
            {anyStale ? <p className="text-amber">† Último cierre válido: sin negociación en la sesión más reciente.</p> : null}
          </>
        ) : (
          <p>Depósitos a plazo 181–360 días y préstamos hipotecarios, promedio de 30 días útiles. Fuente: SBS{sbsAsOf ? ` al ${sbsAsOf}` : ''}.</p>
        )}
      </footer>

      {filings.map((b) => (
        <aside key={b.bankCode} className="border-t border-rule border-l-[3px] border-l-crimson px-3 py-2">
          <p className="type-kicker text-crimson">SMV · Hecho de importancia · {b.displayName}</p>
          <p className="type-deck mt-1 text-[13.5px]">“{b.latestSmvFiling!.summary}”</p>
          <a href={b.latestSmvFiling!.documentUrl} target="_blank" rel="noopener noreferrer" className="type-kicker mt-1 inline-block text-navy">
            ↗ Ver documento oficial
          </a>
        </aside>
      ))}
    </section>
  );
}
