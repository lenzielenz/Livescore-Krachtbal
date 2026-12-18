// Bekercompetitie van de KVKBF — één bron van waarheid voor de bekers, de rondes en hoe een
// bekerwedstrijd zich gedraagt.
//
// Een bekerwedstrijd is een gewone wedstrijd met `reeks: 'beker'` plus twee velden: welke beker
// (`bekerCode`, bv. BHH = Beker Hoger Heren) en welke ronde (`bekerRonde`). De reeks 'beker' houdt
// ze uit elke rangschikking en de kalenderplanning (daar stond 'beker' al als niet-competitie).
//
// Maar de spelregels (helftduur, worpaantal, balkleur) en de safeguarding (foto-tribune enkel op
// volwassen wedstrijden) hangen in de rest van de app aan de reeks. Met 'beker' alleen zou een
// U12-bekerwedstrijd 2×25 min duren en als "volwassen" gelden. Daarom `regelReeks()`: de reeks die
// voor de REGELS telt — voor een beker die van zijn leeftijdsgroep.

import type { Category } from './categories'
import type { Reeks } from './reeksen'

export const BEKER_REEKS = 'beker'

type BekerDef = {
  code: string
  naam: string
  /** Reeks waarvan de spelregels gelden (helftduur, worpen, balkleur, volwassen of niet). */
  regelReeks: Reeks
  categorie: Category
  /** Waar we de ploegen zoeken wanneer de federatie geen reekscode achter de naam zet (jeugd). */
  ploegReeksen: Reeks[]
}

export const BEKERS: readonly BekerDef[] = [
  { code: 'BHH', naam: 'Beker Hoger Heren', regelReeks: '1NAH', categorie: 'senioren', ploegReeksen: ['1NAH', '1NAHB', '2NAH', '2NAHB'] },
  { code: 'BHD', naam: 'Beker Hoger Dames', regelReeks: '1NAD', categorie: 'senioren', ploegReeksen: ['1NAD'] },
  { code: 'BLH', naam: 'Beker Lager Heren', regelReeks: 'LH', categorie: 'senioren', ploegReeksen: ['LH', 'RHA', 'RHB', 'RHC'] },
  { code: 'BLD', naam: 'Beker Lager Dames', regelReeks: 'LD', categorie: 'senioren', ploegReeksen: ['LD', 'RDA', 'RDB'] },
  { code: 'BU18J', naam: 'Beker U18 Jongens', regelReeks: 'U18J', categorie: 'U18', ploegReeksen: ['U18J'] },
  { code: 'BU18M', naam: 'Beker U18 Meisjes', regelReeks: 'U18M', categorie: 'U18', ploegReeksen: ['U18M'] },
  { code: 'BU16J', naam: 'Beker U16 Jongens', regelReeks: 'U16J', categorie: 'U16', ploegReeksen: ['U16J'] },
  { code: 'BU16M', naam: 'Beker U16 Meisjes', regelReeks: 'U16M', categorie: 'U16', ploegReeksen: ['U16M', 'U16MA', 'U16MB'] },
  { code: 'BU14J', naam: 'Beker U14 Jongens', regelReeks: 'U14J', categorie: 'U14', ploegReeksen: ['U14J', 'U14JA', 'U14JB'] },
  { code: 'BU14M', naam: 'Beker U14 Meisjes', regelReeks: 'U14M', categorie: 'U14', ploegReeksen: ['U14M'] },
  { code: 'BU12', naam: 'Beker U12', regelReeks: 'U12', categorie: 'U12', ploegReeksen: ['U12', 'U12A', 'U12B'] },
]

export const BEKER_OPTIONS = BEKERS.map((b) => ({ label: `${b.code} — ${b.naam}`, value: b.code }))

export const BEKER_RONDES = [
  { label: '1/16e finale', value: '1/16' },
  { label: '1/8e finale', value: '1/8' },
  { label: '1/4 finale', value: '1/4' },
  { label: '1/2 finale', value: '1/2' },
  { label: 'Finale', value: 'finale' },
] as const

export type BekerRonde = (typeof BEKER_RONDES)[number]['value']

export function bekerDef(code: unknown): BekerDef | null {
  return BEKERS.find((b) => b.code === code) ?? null
}

/** "1/16e Finale", "1/8e finale", "1/2 Finale", "Finale", "Bekerfinale" → ronde-waarde. */
export function bekerRondeUitTekst(tekst: string): BekerRonde | null {
  const t = tekst.toLowerCase()
  const breuk = /1\s*\/\s*(16|8|4|2)/.exec(t)
  if (breuk) return `1/${breuk[1]}` as BekerRonde
  return /finale/.test(t) ? 'finale' : null
}

export function rondeNaam(ronde: unknown): string {
  return BEKER_RONDES.find((r) => r.value === ronde)?.label ?? ''
}

type BekerVelden = { reeks?: unknown; bekerCode?: unknown; bekerRonde?: unknown }

export function isBekerMatch(m: BekerVelden | null | undefined): boolean {
  return m?.reeks === BEKER_REEKS
}

/** "Beker Hoger Heren · 1/16e finale" — de naam waaronder een bekerwedstrijd overal verschijnt. */
export function bekerLabel(m: BekerVelden): string {
  const def = bekerDef(m.bekerCode)
  const ronde = rondeNaam(m.bekerRonde)
  return [def?.naam ?? 'Beker', ronde].filter(Boolean).join(' · ')
}

/**
 * De reeks die voor de spelregels en de safeguarding telt. Gewone wedstrijden: hun eigen reeks.
 * Bekerwedstrijden: de reeks van hun leeftijdsgroep (zie BEKERS). Een beker zonder code valt terug
 * op 'beker' — de oude, senioren-standaard.
 */
export function regelReeks(m: BekerVelden | null | undefined): Reeks {
  if (m && isBekerMatch(m)) return bekerDef(m.bekerCode)?.regelReeks ?? (BEKER_REEKS as Reeks)
  return (m?.reeks ?? '') as Reeks
}
