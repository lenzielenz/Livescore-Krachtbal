import { AGE_CATEGORIES, type AgeCategory, magSpelen } from './age-categories'
import type { Toon } from './leden-register'
import { REEKS_OPTIONS, reeksNaam } from './reeksen'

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

/**
 * In welke ploegen kan een nieuwe speler terecht? `eerst` zijn die van zijn leeftijd en geslacht, `hoger` die van één
 * leeftijd hoger (dat mag ook). De rest valt weg. Heeft de club niets voor hem (te jong, te oud), dan blijven de ploegen
 * over die er het dichtst bij liggen, met `geen` erbij: zo kan hij toch lid worden.
 */
export function ploegKeuze<P extends Pick<VPloeg, 'cat' | 'voor'>>(ploegen: P[], cat: AgeCategory | null, geslacht: 'm' | 'v' | null): { eerst: P[]; hoger: P[]; geen: boolean } {
  const zelfde = ploegen.filter((p) => !geslacht || !p.voor || p.voor === geslacht)
  if (!cat) return { eerst: zelfde, hoger: [], geen: false }
  const mag = (l: P[]) => l.filter((p) => past({ cat, geslacht, hogerVerbod: false }, p).mag)
  // Is er voor een meisje enkel een jongensploeg (of omgekeerd), dan telt die mee.
  const kan = mag(zelfde).length ? mag(zelfde) : mag(ploegen)
  const eigen = kan.filter((p) => p.cat === cat)
  if (kan.length) return eigen.length ? { eerst: eigen, hoger: kan.filter((p) => p.cat !== cat), geen: false } : { eerst: kan, hoger: [], geen: false }
  const ver = (p: P) => Math.abs(AGE_CATEGORIES.indexOf(p.cat) - AGE_CATEGORIES.indexOf(cat))
  const bron = zelfde.length ? zelfde : ploegen
  const dichtst = Math.min(...bron.map(ver))
  return { eerst: bron.filter((p) => ver(p) === dichtst), hoger: [], geen: bron.length > 0 }
}

/** "U18 Jongens", en "U18 Jongens · ploeg A" als een club er twee in dezelfde reeks heeft. */
export function ploegLabels(teams: { naam: string; reeks: string | null }[]): string[] {
  const label = (t: { naam: string; reeks: string | null }) => (t.reeks ? reeksNaam(t.reeks) : t.naam)
  return teams.map((t) => {
    const l = label(t)
    const letter = /\s([A-Z]|\d)$/.exec(t.naam.trim())?.[1]
    return letter && t.reeks && teams.filter((x) => label(x) === l).length > 1 ? `${l} · ploeg ${letter}` : l
  })
}

/** Van jong naar oud, en binnen een leeftijd in de volgorde van de federatie. */
export function opReeks<T extends { naam: string; reeks: string | null; cat: AgeCategory }>(teams: T[]): T[] {
  const rang = (t: T) => AGE_CATEGORIES.indexOf(t.cat) * 100 + REEKS_OPTIONS.findIndex((o) => o.value === t.reeks)
  return [...teams].sort((a, b) => rang(a) - rang(b) || a.naam.localeCompare(b.naam))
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

/**
 * De ploegen van één club om te tonen of uit te kiezen, van jong naar oud en zonder de clubnaam: die weet je al.
 * Staan ploegen van verschillende clubs door elkaar, gebruik dan de volledige naam.
 */
export function eigenPloegen(docs: { id: unknown; name?: unknown; reeks?: unknown; category?: unknown }[]): { id: number; naam: string; reeks: string | null; cat: AgeCategory }[] {
  const op = opReeks(docs.map((t) => ({ id: Number(t.id), naam: String(t.name ?? ''), reeks: t.reeks ? String(t.reeks) : null, cat: AGE_CATEGORIES.includes(t.category as AgeCategory) ? (t.category as AgeCategory) : ('senioren' as AgeCategory) })))
  const labels = ploegLabels(op)
  return op.map((t, i) => ({ ...t, naam: labels[i]! }))
}
