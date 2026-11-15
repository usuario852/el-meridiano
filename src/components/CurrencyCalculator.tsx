'use client';
import { useState } from 'react';
import type { MarketsSnapshot } from '@/types/meridiano';
import { fmtNumber } from '@/lib/format';

type Currency = 'PEN' | 'USD' | 'EUR' | 'BTC';

/**
 * Calculadora Multi-Divisa (MD #2 §4.1, Módulo 4) al tipo de cambio oficial BCRP (venta) del día.
 * BTC usa la cotización BTC-USD del snapshot. Todo se expresa vía soles.
 */
export function CurrencyCalculator({ markets }: { markets: MarketsSnapshot }) {
  const btcUsd = markets.assets.find((a) => a.symbol === 'BTC-USD')?.price;
  const penPer: Record<Currency, number | undefined> = {
    PEN: 1,
    USD: markets.bcrpOfficialFx.sellPen,
    EUR: markets.bcrpOfficialFx.euroPen,
    BTC: btcUsd != null ? btcUsd * markets.bcrpOfficialFx.sellPen : undefined,
  };
  const currencies = (Object.keys(penPer) as Currency[]).filter((c) => penPer[c] != null);
  const [source, setSource] = useState<{ currency: Currency; raw: string }>({ currency: 'USD', raw: '100' });

  const amount = Number.parseFloat(source.raw.replace(',', '.'));
  const inPen = Number.isFinite(amount) ? amount * penPer[source.currency]! : null;

  return (
    <section aria-label="Calculadora multi-divisa" className="border border-rule bg-surface">
      <h2 className="type-kicker border-b-2 border-rule-heavy px-3 py-2 text-ink">Calculadora · TC BCRP venta</h2>
      <div className="divide-y divide-rule">
        {currencies.map((c) => {
          const value =
            c === source.currency ? source.raw : inPen == null ? '' : fmtNumber(inPen / penPer[c]!, c === 'BTC' ? 6 : 2).replace(/,/g, '');
          return (
            <label key={c} className="flex h-9 items-center gap-2 px-3">
              <span className="type-data w-9 font-semibold text-ink">{c}</span>
              <input
                inputMode="decimal"
                value={value}
                onChange={(e) => setSource({ currency: c, raw: e.target.value })}
                aria-label={`Monto en ${c}`}
                className="tabular h-7 min-w-0 flex-1 border border-rule bg-paper px-2 text-right text-[16px] text-ink outline-none focus:border-ink"
              />
            </label>
          );
        })}
      </div>
      <p className="type-meta border-t border-rule px-3 py-1.5 text-[10.5px]">
        US$ 1 = S/ {fmtNumber(markets.bcrpOfficialFx.sellPen, 3)} · € 1 = S/ {fmtNumber(markets.bcrpOfficialFx.euroPen, 3)}
      </p>
    </section>
  );
}
