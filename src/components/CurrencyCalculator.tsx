'use client';
import { useState } from 'react';
import type { MarketsSnapshot } from '@/types/meridiano';
import { SectionHead } from '@/components/SectionHead';
import { fmtNumber } from '@/lib/format';

type Currency = 'PEN' | 'USD' | 'EUR' | 'BTC';
const LABEL: Record<Currency, string> = { PEN: 'Soles', USD: 'Dólares', EUR: 'Euros', BTC: 'Bitcoin' };

/**
 * Calculadora de cambio (MD #2 §4.1, prototipo v1.2) al tipo de cambio oficial BCRP (venta) del día.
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
  const [source, setSource] = useState<{ currency: Currency; raw: string }>({ currency: 'PEN', raw: '1000' });

  const amount = Number.parseFloat(source.raw.replace(/,/g, ''));
  const inPen = Number.isFinite(amount) ? amount * penPer[source.currency]! : null;

  return (
    <section aria-label="Calculadora de cambio" className="sect">
      <SectionHead title="Calculadora de cambio" note="Tipo BCRP" />
      <div className="calc">
        {currencies.map((c) => {
          const value = c === source.currency ? source.raw : inPen == null ? '' : fmtNumber(inPen / penPer[c]!, c === 'BTC' ? 6 : 2);
          return (
            <label key={c}>
              {LABEL[c]}
              <input inputMode="decimal" value={value} onChange={(e) => setSource({ currency: c, raw: e.target.value })} aria-label={`Monto en ${LABEL[c].toLowerCase()}`} />
            </label>
          );
        })}
      </div>
      <p className="note num">
        Dólar {fmtNumber(markets.bcrpOfficialFx.sellPen, 3)} · Euro {fmtNumber(markets.bcrpOfficialFx.euroPen, 3)}
        {btcUsd != null ? ` · Bitcoin US$ ${fmtNumber(btcUsd, 0)}` : ''}
      </p>
    </section>
  );
}
