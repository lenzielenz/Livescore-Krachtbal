// Referendum: speler, speelster en belofte van het jaar. Pure regels — geen DB.
//
// Het verloop: de federatie vraagt de clubs hun namen (`doorgeven`), de clubs geven ze door, pas dan start de
// federatie het stemmen (`open`). Daarna sluit ze (`gesloten`) en maakt ze de uitslag bekend (`gepubliceerd`).
//
// Bron van de namen: jaarverslag 2025-2026 van het Nationaal Sportcomité. Bij dames en heren 4 namen per club, hoeveel
// ploegen die club ook in 1ste nationale heeft; de beloftevolle jongeren zitten in die 4. De voorwaarde van 5 gespeelde
// wedstrijden is vervallen (jaarverslagen 2023-2024 en 2024-2025). Het RCVK zelf zegt niets over het referendum, en
// nergens staat wie stemt of hoe oud een belofte is: dat kiest de federatie per ronde.
//
// Elke stemmer geeft 5, 4, 3, 2 en 1 punt aan vijf doorgegeven spelers van zijn competitie, nooit aan zichzelf en nooit
// aan iemand van de eigen club. Eén keer: ingediend is definitief. De punten worden opgeteld; de hoogste is speler
// (heren) of speelster (dames) van het jaar, de beste jonger dan `maxLeeftijdBelofte` op de peildatum is de belofte.

export const PUNTEN = [5, 4, 3, 2, 1] as const
export const NAMEN_PER_CLUB = 4
export const MAX_LEEFTIJD_BELOFTE = 21

export type RondeStatus = 'voorbereiding' | 'doorgeven' | 'open' | 'gesloten' | 'gepubliceerd'
/** Wie stemt: enkel wie zijn club doorgaf, of iedereen die in de reeks speelt. Kiezen kan altijd enkel uit de namen. */
export type WieStemt = 'doorgegeven' | 'reeks'

export type Competitie = 'heren' | 'dames'
export type Kandidaat = { id: number; naam: string; clubId: number | null; clubNaam: string; geboortedatum?: string | null }
export type StemRegel = { speler: number; punten: number }
export type Stem = { stemmer: number; regels: StemRegel[] }

export const PRIJZEN: Record<Competitie, { jaar: string; belofte: string }> = {
  heren: { jaar: 'Speler van het jaar', belofte: 'Belofte van het jaar (jongens)' },
  dames: { jaar: 'Speelster van het jaar', belofte: 'Belofte van het jaar (meisjes)' },
}

/** Kan er vandaag gestemd worden? De laatste dag telt mee. Datums als JJJJ-MM-DD. */
export const stemmenLoopt = (r: { status: RondeStatus; stemmenTot: string | null }, vandaag: string): boolean =>
  r.status === 'open' && (!r.stemmenTot || vandaag <= r.stemmenTot)

/** Wat is er mis met de namen van een club? Null = goed. Minder dan gevraagd mag: niet elke club heeft er zoveel. */
export function namenBezwaar(keuze: number[], toegelaten: ReadonlySet<number>, aantal: number): string | null {
  if (!keuze.length) return 'Kies eerst je spelers.'
  if (new Set(keuze).size !== keuze.length) return 'Elke speler maar één keer.'
  if (keuze.length > aantal) return `Hoogstens ${aantal} namen.`
  if (keuze.some((id) => !toegelaten.has(id))) return 'Een gekozen speler is niet van deze club.'
  return null
}

/** Clubs waarvan de stemmers geen vijf keuzes hebben: te weinig namen van andere clubs. Leeg = starten kan. */
export function teWeinigKeuze(kandidaten: Pick<Kandidaat, 'clubId'>[], stemmersPerClub: Iterable<number | null>): (number | null)[] {
  return [...new Set(stemmersPerClub)].filter((club) => kandidaten.filter((k) => k.clubId !== club).length < PUNTEN.length)
}

export type Bezorging = 'gestemd' | 'geopend' | 'toegekomen' | 'verstuurd' | 'terug' | 'niet'
/** Hoe ver staat het bericht bij deze speler? Altijd de verste stap: wie stemde, kreeg het ook. */
export function bezorging(d: { verstuurdOp: string | null; toegekomenOp: string | null; geopendOp: string | null; gestemdOp: string | null; mailFout: string | null }): Bezorging {
  if (d.gestemdOp) return 'gestemd'
  if (d.geopendOp) return 'geopend'
  if (d.toegekomenOp) return 'toegekomen'
  if (d.mailFout) return 'terug'
  return d.verstuurdOp ? 'verstuurd' : 'niet'
}

/** Leeftijd (in hele jaren) op de peildatum. */
export function leeftijdOp(geboortedatum: string | Date | null | undefined, peildatum: Date): number | null {
  if (!geboortedatum) return null
  const g = new Date(geboortedatum)
  if (Number.isNaN(g.getTime())) return null
  let jaren = peildatum.getUTCFullYear() - g.getUTCFullYear()
  const nogNiet =
    peildatum.getUTCMonth() < g.getUTCMonth() || (peildatum.getUTCMonth() === g.getUTCMonth() && peildatum.getUTCDate() < g.getUTCDate())
  if (nogNiet) jaren -= 1
  return jaren
}

export function isBelofte(k: Pick<Kandidaat, 'geboortedatum'>, peildatum: Date, maxLeeftijd: number = MAX_LEEFTIJD_BELOFTE): boolean {
  const l = leeftijdOp(k.geboortedatum, peildatum)
  return l != null && l < maxLeeftijd
}

/** Voor wie mag deze stemmer stemmen? Zelfde competitie, niet zichzelf, niet de eigen club. */
export function kiesbaarVoor(stemmer: { id: number; clubId: number | null }, kandidaten: Kandidaat[]): Kandidaat[] {
  return kandidaten.filter((k) => k.id !== stemmer.id && (stemmer.clubId == null || k.clubId !== stemmer.clubId))
}

/** Wat is er mis met deze stem? Lege lijst = geldig. */
export function stemFouten(regels: StemRegel[], stemmer: { id: number; clubId: number | null }, kandidaten: Kandidaat[]): string[] {
  const fouten: string[] = []
  const kiesbaar = new Map(kiesbaarVoor(stemmer, kandidaten).map((k) => [k.id, k]))
  const alle = new Map(kandidaten.map((k) => [k.id, k]))
  if (regels.length !== PUNTEN.length) fouten.push(`Kies precies ${PUNTEN.length} spelers.`)
  const punten = regels.map((r) => r.punten).sort((a, b) => b - a)
  if (punten.join() !== [...PUNTEN].slice(0, regels.length).join() || regels.length !== PUNTEN.length) {
    if (regels.length === PUNTEN.length) fouten.push('Geef elk van de punten 5, 4, 3, 2 en 1 precies één keer.')
  }
  if (new Set(regels.map((r) => r.speler)).size !== regels.length) fouten.push('Elke speler maar één keer.')
  for (const r of regels) {
    if (r.speler === stemmer.id) fouten.push('Je kan niet op jezelf stemmen.')
    else if (!kiesbaar.has(r.speler)) {
      const k = alle.get(r.speler)
      fouten.push(k ? `${k.naam} is van je eigen club.` : 'Een gekozen speler doet niet mee in jouw competitie.')
    }
  }
  return [...new Set(fouten)]
}

export type UitslagRij = Kandidaat & { totaal: number; perPunt: Record<number, number>; stemmen: number }

/**
 * Optellen. Bij gelijke stand: wie meer keer 5 punten kreeg, dan meer keer 4, enz.; daarna op naam
 * (zodat de volgorde stabiel is — de federatie beslist een echte ex aequo zelf).
 */
export function telUitslag(stemmen: Stem[], kandidaten: Kandidaat[]): UitslagRij[] {
  const rij = new Map<number, UitslagRij>(
    kandidaten.map((k) => [k.id, { ...k, totaal: 0, perPunt: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }, stemmen: 0 }]),
  )
  for (const s of stemmen) {
    for (const r of s.regels) {
      const k = rij.get(r.speler)
      if (!k || !PUNTEN.includes(r.punten as (typeof PUNTEN)[number])) continue
      k.totaal += r.punten
      k.perPunt[r.punten] += 1
      k.stemmen += 1
    }
  }
  return [...rij.values()]
    .filter((r) => r.totaal > 0)
    .sort((a, b) => b.totaal - a.totaal || PUNTEN.reduce((d, p) => d || b.perPunt[p] - a.perPunt[p], 0) || a.naam.localeCompare(b.naam))
}
