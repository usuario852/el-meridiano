'use client';
import { useState } from 'react';
import type { PeruvianBankCard } from '@/types/meridiano';
import { useTerminal } from '@/components/TerminalContext';
import { SectionHead } from '@/components/SectionHead';
import { changeArrow, changeTone, fmtNumber, fmtSignedPercent } from '@/lib/format';

type Tab = 'BOLSA' | 'MULTIPLOS' | 'SBS';
const TABS: Array<[Tab, string]> = [
  ['BOLSA', 'Bolsa'],
  ['MULTIPLOS', 'Múltiplos'],
  ['SBS', 'Tasas SBS'],
];

/** Marca circular de 22px (prototipo v1.2 `.bmark`): color e iniciales de cada banco. */
const MARK: Record<PeruvianBankCard['bankCode'], { name: string; mark: string; color: string }> = {
  BCP: { name: 'BCP', mark: 'bcp', color: '#002A8D' },
  BBVA: { name: 'BBVA', mark: 'BBVA', color: '#004481' },
  INTERBANK: { name: 'Interbank', mark: 'IB', color: '#00A94F' },
  SCOTIABANK: { name: 'Scotiabank', mark: 'S', color: '#EC111A' },
};

const dash = <span className="text-muted">—</span>;
const pct = (v: number | null, decimals = 2) => (v == null ? dash : `${fmtNumber(v, decimals)}%`);

function isRecentFiling(date: string): boolean {
  const t = Date.parse(date);
  return Number.isFinite(t) && Date.now() - t <= 48 * 3_600_000;
}

/** Variación del día: la de NYSE para quien tiene ADR propio; la de la BVL para BBVA y Scotiabank. */
function dayChange(bank: PeruvianBankCard): number {
  return !bank.nyseIsParentCompany && bank.nyseChangePercent != null ? bank.nyseChangePercent : bank.bvlChangePercent;
}

/**
 * Los cuatro grandes bancos (MD #3 §4.2, prototipo v1.2): tres pestañas de 0 ms, filas de 38px.
 * ERRATA v1.1: BBVA Perú y Scotiabank Perú no cotizan en NYSE → «— matriz»; múltiplos sobre la BVL.
 */
export function PeruvianBigFourBanksTable({ banks }: { banks: PeruvianBankCard[] }) {
  const [tab, setTab] = useState<Tab>('BOLSA');
  const { selection, select } = useTerminal();
  const filing = banks.find((b) => b.latestSmvFiling && isRecentFiling(b.latestSmvFiling.date));
  const anyStale = banks.some((b) => b.isStaleFallback);
  const sbsAsOf = banks.find((b) => b.sbsAsOf)?.sbsAsOf;

  return (
    <section data-testid="peruvian-banks-table" aria-label="Los cuatro grandes bancos" className="sect sec-ECONOMIA">
      <SectionHead title="Los cuatro grandes bancos" note="NYSE · BVL · SBS" />
      <div className="tabs" role="tablist" aria-label="Vista de bancos">
        {TABS.map(([key, label]) => (
          <button key={key} className="tab instant" role="tab" type="button" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="tbl banks">
          <thead>
            <tr>
              <th>Banco</th>
              {tab === 'BOLSA' ? (
                <>
                  <th className="r">NYSE US$</th>
                  <th className="r">BVL S/</th>
                  <th className="r">Día</th>
                </>
              ) : tab === 'MULTIPLOS' ? (
                <>
                  <th className="r">P/E</th>
                  <th className="r">Dividendo</th>
                  <th className="r">ROE</th>
                </>
              ) : (
                <>
                  <th className="r">Plazo S/</th>
                  <th className="r">Plazo US$</th>
                  <th className="r">Hipot.</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {banks.map((bank) => {
              const m = MARK[bank.bankCode];
              const selected = selection.kind === 'BANK' && selection.bankCode === bank.bankCode;
              const change = dayChange(bank);
              return (
                <tr key={bank.bankCode} className={selected ? 'sel' : undefined} onClick={() => select({ kind: 'BANK', bankCode: bank.bankCode })}>
                  <td>
                    <button type="button" className="bank" aria-pressed={selected} title={bank.displayName}>
                      <span className="bmark" style={{ background: m.color }} aria-hidden="true">
                        {m.mark}
                      </span>
                      {m.name}
                    </button>
                  </td>
                  {tab === 'BOLSA' ? (
                    <>
                      <td
                        className={`r num ${bank.nyseIsParentCompany ? 'parent' : ''}`}
                        title={
                          bank.nyseIsParentCompany
                            ? `Sin ADR propio. Matriz ${bank.nyseTicker ?? ''}${bank.nysePriceUsd != null ? `: US$ ${fmtNumber(bank.nysePriceUsd)}` : ''}`
                            : (bank.nyseTicker ?? undefined)
                        }
                      >
                        {bank.nyseIsParentCompany ? (
                          <>
                            —<small>matriz</small>
                          </>
                        ) : bank.nysePriceUsd != null ? (
                          fmtNumber(bank.nysePriceUsd)
                        ) : (
                          dash
                        )}
                      </td>
                      <td className="r num">
                        {fmtNumber(bank.bvlPricePen, bank.bvlPricePen < 10 ? 2 : 1)}
                        {bank.isStaleFallback ? <sup className="text-muted">†</sup> : null}
                      </td>
                      <td className={`r num ${changeTone(change)}`}>
                        {changeArrow(change)} {fmtSignedPercent(change).replace('+', '')}
                      </td>
                    </>
                  ) : tab === 'MULTIPLOS' ? (
                    <>
                      <td className="r num">{bank.peRatio == null ? dash : fmtNumber(bank.peRatio, 1)}</td>
                      <td className="r num">{pct(bank.dividendYieldPercent, 1)}</td>
                      <td className="r num">{pct(bank.roePercent, 1)}</td>
                    </>
                  ) : (
                    <>
                      <td className="r num">{pct(bank.sbsRates.termDepositPen360d)}</td>
                      <td className="r num">{pct(bank.sbsRates.termDepositUsd360d)}</td>
                      <td className="r num">{pct(bank.sbsRates.mortgageAvgPen)}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="note">
        {tab === 'SBS'
          ? `Depósitos a plazo de 181 a 360 días e hipotecarios, promedio de 30 días útiles. Fuente: SBS${sbsAsOf ? `, corte al ${sbsAsOf}` : ', último corte disponible'}.`
          : tab === 'MULTIPLOS'
            ? 'Múltiplos calculados sobre la Bolsa de Lima. Interbank cotiza en dólares (IFS) y se convierte a soles con el tipo BCRP.'
            : 'BBVA Perú y Scotiabank Perú no cotizan en Nueva York; su variación y múltiplos salen de la Bolsa de Lima.'}
        {tab === 'BOLSA' && anyStale ? ' † Último cierre válido: no hubo negociación en la sesión más reciente.' : ''}
      </p>

      {filing?.latestSmvFiling ? (
        <div className="smv">
          <b>Hecho de importancia en la SMV.</b> {MARK[filing.bankCode].name}, {filing.latestSmvFiling.date}: {filing.latestSmvFiling.summary}.{' '}
          <a href={filing.latestSmvFiling.documentUrl} target="_blank" rel="noopener noreferrer">
            Ver el documento
          </a>
        </div>
      ) : null}
    </section>
  );
}
