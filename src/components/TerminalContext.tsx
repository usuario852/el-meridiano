'use client';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * Estado compartido de la Terminal Financiera: qué serie muestra el gráfico causa-efecto.
 * Lo cambian la tabla de bancos, la tabla de activos y el botón "Cargar en Terminal" de las
 * Píldoras Financieras Vivas (0 ms, MD #2 §6.1).
 */
export type TerminalSelection = { kind: 'ASSET'; symbol: string } | { kind: 'BANK'; bankCode: string };

interface TerminalContextValue {
  selection: TerminalSelection;
  select: (selection: TerminalSelection) => void;
}

const Ctx = createContext<TerminalContextValue | null>(null);

export function TerminalProvider({ children }: { children: ReactNode }) {
  const [selection, select] = useState<TerminalSelection>({ kind: 'ASSET', symbol: 'USD/PEN' });
  const value = useMemo(() => ({ selection, select }), [selection]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTerminal(): TerminalContextValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useTerminal requiere <TerminalProvider>');
  return value;
}

/** Convierte el símbolo de una píldora (BAP, IFS, BBVAC1, HG=F…) en una selección de la terminal. */
export function selectionForTicker(ticker: string): TerminalSelection {
  const bankByTicker: Record<string, string> = { BAP: 'BCP', CREDITC1: 'BCP', BBVAC1: 'BBVA', IFS: 'INTERBANK', SCOTIAC1: 'SCOTIABANK' };
  const bank = bankByTicker[ticker.replace(/\.LM$/, '')];
  return bank ? { kind: 'BANK', bankCode: bank } : { kind: 'ASSET', symbol: ticker };
}
