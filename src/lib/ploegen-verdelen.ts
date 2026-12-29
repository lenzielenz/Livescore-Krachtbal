import { AGE_CATEGORIES, type AgeCategory, magSpelen } from './age-categories'
import type { Toon } from './leden-register'

// Een club verdeelt haar spelers over de ploegen en hun coach (/club/ploegen). Hier de regels, puur en getest: wie past
// in welke ploeg, en welk rugnummer krijgt iemand die verhuist. De databank staat in lib/ploegen-verdelen-server.ts.

export type VSpeler = { id: number; naam: string; nr: number; ploeg: number; cat: AgeCategory | null; geslacht: 'm' | 'v' | null; hogerVerbod: boolean; toon: Toon }
/** `mag`: deze gebruiker maakt de opstelling (een trainer kijkt enkel). */
export type Volgende = { match: number; mag: boolean; datum: string; tegen: string; thuis: boolean; ja: number; nee: number; open: number; stand: 'klaar' | 'bezig' | null }
export type VPloeg = { id: number; naam: string; reeks: string; cat: AgeCategory; voor: 'm' | 'v' | null; coaches: { id: number; naam: string }[]; volgende: Volgende | null; verdeelt: boolean }

/** Mag deze speler naar deze ploeg? `let` is wat de club moet weten, ook als het mag. */
export function past(s: Pick<VSpeler, 'cat' | 'geslacht' | 'hogerVerbod'>, p: Pick<VPloeg, 'cat' | 'voor'>): { mag: boolean; let: string | null } {
  if (s.cat) {
    const r = magSpelen(s.cat, p.cat, s.hogerVerbod)
    if (r === 'BLOCK') return { mag: false, let: 'Te oud' }
    if (r === 'BLOCK_TE_HOOG') return { mag: false, let: 'Te jong' }
    if (r === 'WARN_VERBOD') return { mag: false, let: 'Mag niet hoger spelen' }
  }
  if (s.geslacht && p.voor && s.geslacht !== p.voor) return { mag: true, let: p.voor === 'v' ? 'Damesploeg' : 'Herenploeg' }
  return { mag: true, let: s.cat ? null : 'Geboortedatum ontbreekt' }
}

/** Zit iemand in een ploeg waar hij te oud of te jong voor is (na een nieuw seizoen)? Dan de ploeg waar hij wel hoort, als dat er precies één is. */
export function hoortBij(s: VSpeler, ploegen: VPloeg[]): number | null {
  const nu = ploegen.find((p) => p.id === s.ploeg)
  if (!s.cat || !nu || past(s, nu).mag) return null
  // Zijn eigen leeftijd eerst; heeft de club die niet, dan één hoger.
  for (const hoger of [0, 1]) {
    const cat = AGE_CATEGORIES[AGE_CATEGORIES.indexOf(s.cat) + hoger]
    const l = ploegen.filter((p) => p.cat === cat && past(s, p).mag && (!s.geslacht || !p.voor || p.voor === s.geslacht))
    if (l.length) return l.length === 1 ? l[0]!.id : null
  }
  return null
}

/** Het eigen nummer als het vrij is, anders het laagste vrije. */
export function vrijNummer(wens: number, bezet: ReadonlySet<number>): number {
  if (wens > 0 && !bezet.has(wens)) return wens
  let n = 1
  while (bezet.has(n)) n++
  return n
}

/** "Jelle Jacobs" wordt "Jelle J." voor op een kaartje. */
export function kortNaam(naam: string): string {
  const [voor, ...rest] = naam.trim().split(/\s+/)
  const letter = rest.length ? rest[rest.length - 1]![0] : ''
  return letter ? `${voor} ${letter}.` : (voor ?? '')
}
