import { brusselsParts, brusselsWallUtc, dateStrBE, shiftDateStr } from './datetime'
import { feestdag } from './feestdagen'

// Termijnen van de federatie lopen in werkdagen (RVIO). Puur, dus ook bruikbaar op het scherm.

export const VOORBEHOUD_WERKDAGEN = 5

/** Puur: is die datum (`YYYY-MM-DD`) een werkdag — geen zaterdag, zondag of wettelijke feestdag? */
export function isWerkdag(dag: string): boolean {
  const [y, m, d] = dag.split('-').map(Number)
  const wd = brusselsParts(brusselsWallUtc(y!, m!, d!, 12)).weekdayMon0
  return wd < 5 && feestdag(dag) == null
}

/**
 * Puur: het einde (23:59 Belgische tijd) van de n-de werkdag na `vanaf`. Zaterdag, zondag en de
 * wettelijke feestdagen (lib/feestdagen.ts) tellen niet.
 */
export function werkdagenNa(vanaf: Date, n: number = VOORBEHOUD_WERKDAGEN): Date {
  let dag = dateStrBE(vanaf)
  let geteld = 0
  while (geteld < n) {
    dag = shiftDateStr(dag, 1)
    if (isWerkdag(dag)) geteld++
  }
  const [y, m, d] = dag.split('-').map(Number)
  return brusselsWallUtc(y!, m!, d!, 23, 59)
}
