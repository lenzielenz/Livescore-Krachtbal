import { AGE_CATEGORIES, type AgeCategory, magSpelen } from './age-categories'
import type { Indeling } from './indeling'
import type { Toon } from './leden-register'
import { REEKS_OPTIONS, reeksNaam } from './reeksen'

// Een club verdeelt haar spelers over de ploegen en hun coach (/club/ploegen). Hier de regels, puur en getest: wie past
// in welke ploeg, in welke groep staat hij (heren, dames, jeugd per leeftijd), en welk rugnummer krijgt iemand die
// verhuist. De databank staat in lib/ploegen-verdelen-server.ts.

/** Waar iemand staat: bij een ploeg (haar id), in de poule (nog te verdelen) of bij de vlinders (vullen overal aan). */
export type Plek = number | Exclude<Indeling, 'ploeg'>
/** `ploeg`: aan welke ploeg hij hangt. Bij de poule en de vlinders telt dat niet mee; `plek` zegt waar hij staat. */
export type VSpeler = { id: number; naam: string; nr: number; ploeg: number; plek: Plek; cat: AgeCategory | null; geslacht: 'm' | 'v' | null; hogerVerbod: boolean; toon: Toon }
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

/** Vult hij hier aan? Bij volwassenen speelt een vrouw niet bij de heren, en omgekeerd. */
export const kanInvallen = (s: Pick<VSpeler, 'cat' | 'geslacht' | 'hogerVerbod'>, p: Pick<VPloeg, 'cat' | 'voor'>): boolean => past(s, p).mag && !(p.cat === 'senioren' && s.geslacht && p.voor && s.geslacht !== p.voor)

/**
 * Aan welke ploeg hangt een vlinder? De laagste van zijn leeftijd. Zo telt het vastspelen juist: elke keer dat hij in een
 * hogere ploeg aanvult, telt mee, en na het maximum zit hij daar vast zoals iedereen.
 */
export function vlinderPloeg(s: Pick<VSpeler, 'cat' | 'geslacht' | 'hogerVerbod'>, ploegen: (Pick<VPloeg, 'id' | 'cat' | 'voor'> & { rang: number | null })[]): number | null {
  const kan = ploegen.filter((p) => kanInvallen(s, p))
  const eigen = kan.filter((p) => p.cat === s.cat)
  return (eigen.length ? eigen : kan).sort((a, b) => (b.rang ?? -1) - (a.rang ?? -1) || a.id - b.id)[0]?.id ?? null
}

export type GroepId = 'heren' | 'dames' | 'gemengd' | AgeCategory
export const groepNaam = (g: GroepId): string => ({ heren: 'Heren', dames: 'Dames', gemengd: 'Gemengd' })[g as 'heren'] ?? g
const VOLGORDE: GroepId[] = ['heren', 'dames', 'gemengd', ...[...AGE_CATEGORIES].reverse().filter((c) => c !== 'senioren')]

export const groepVanPloeg = (p: Pick<VPloeg, 'cat' | 'voor'>): GroepId => (p.cat !== 'senioren' ? p.cat : p.voor === 'm' ? 'heren' : p.voor === 'v' ? 'dames' : 'gemengd')

/** In welke groep staat hij? Bij zijn ploeg; en zonder ploeg waar hij hoort: heren, dames, of de jeugd van zijn leeftijd. */
export function groepVan(s: VSpeler, ploegen: VPloeg[]): GroepId {
  const bij = ploegen.find((p) => p.id === (typeof s.plek === 'number' ? s.plek : s.ploeg))
  if (bij && typeof s.plek === 'number') return groepVanPloeg(bij)
  const zijn = new Set(ploegen.map(groepVanPloeg))
  if (s.cat && s.cat !== 'senioren') {
    if (zijn.has(s.cat)) return s.cat
    // Geen ploeg van zijn leeftijd: dan de ploeg erboven waar hij mag spelen.
    const hoger = ploegen.filter((p) => kanInvallen(s, p)).sort((a, b) => Number(s.geslacht === b.voor) - Number(s.geslacht === a.voor))[0]
    return hoger ? groepVanPloeg(hoger) : s.cat
  }
  const wil: GroepId | null = s.geslacht === 'm' ? 'heren' : s.geslacht === 'v' ? 'dames' : null
  if (wil) return !zijn.has(wil) && zijn.has('gemengd') ? 'gemengd' : wil
  return bij ? groepVanPloeg(bij) : 'heren'
}

export type Groep = { id: GroepId; naam: string; ploegen: VPloeg[]; spelers: VSpeler[] }
/** De groepen van een club: heren, dames, en dan de jeugd van oud naar jong. Enkel waar er een ploeg of een speler is. */
export function groepen(ploegen: VPloeg[], spelers: VSpeler[]): Groep[] {
  const van = new Map(spelers.map((s) => [s.id, groepVan(s, ploegen)]))
  return VOLGORDE.map((id) => ({ id, naam: groepNaam(id), ploegen: ploegen.filter((p) => groepVanPloeg(p) === id), spelers: spelers.filter((s) => van.get(s.id) === id) })).filter((g) => g.ploegen.length || g.spelers.length)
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

/** Wie een nummer heeft dat al bezet is (door iemand die al meespeelt of vóór hem in de rij), krijgt het laagste vrije. Enkel die staan in het antwoord. */
export function vrijeNummers(nieuw: { id: number; nr: number }[], al: number[] = []): Record<number, number> {
  const bezet = new Set(al)
  // Wie zijn eigen nummer kan houden, gaat voor: anders pikt een ander het in.
  const uit: Record<number, number> = {}
  const botst: number[] = []
  for (const { id, nr } of nieuw) {
    if (nr > 0 && !bezet.has(nr)) bezet.add(nr)
    else botst.push(id)
  }
  for (const id of botst) bezet.add((uit[id] = vrijNummer(0, bezet)))
  return uit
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
