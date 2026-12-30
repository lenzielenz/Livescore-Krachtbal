import { reeksNaam } from './reeksen'

// De reeksen in drie groepen, voor een kiezer waarin je je reeks meteen vindt.
export type ReeksGroep = 'heren' | 'dames' | 'jeugd'
export type ReeksOptie = { value: string; label: string }

export function reeksGroep(reeks: string): ReeksGroep {
  if (/^U\d/.test(reeks)) return 'jeugd'
  return /dames/i.test(reeksNaam(reeks)) ? 'dames' : 'heren'
}

const TITEL: Record<ReeksGroep, string> = { heren: 'Heren', dames: 'Dames', jeugd: 'Jeugd' }

/** Enkel groepen waar iets in zit, de reeksen in hun gewone volgorde. */
export function perGroep(opties: ReeksOptie[]): { key: ReeksGroep; titel: string; reeksen: ReeksOptie[] }[] {
  return (['heren', 'dames', 'jeugd'] as const)
    .map((key) => ({ key, titel: TITEL[key], reeksen: opties.filter((o) => reeksGroep(o.value) === key) }))
    .filter((g) => g.reeksen.length > 0)
}
