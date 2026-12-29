import { dateStrBE } from './datetime'

// Van club veranderen. Puur: de regels, zonder databank (lib/clubwissel-server.ts).
//
//   · juni        Elke speler mag elk jaar weg, met een aangetekende brief tussen 1 en 30 juni aan zijn club én de
//                 federatie (decreet van 24 juli 1996, art. 3). De oude club moet dat erkennen: haar akkoord is niet
//                 nodig. Het gaat in op 1 juli.
//   · vrij        Buiten juni: de oude club schrijft hem af (RVIO art. 45.2), daarna bevestigt de federatie.
//   · inactief    De oude club stopte of fuseerde: enkel de federatie kan dat zo aanvragen.
//
// Een vergoeding vragen of betalen is verboden (decreet art. 3 §2). Een schorsing loopt gewoon door bij de nieuwe
// club (RVIO art. 23.4): ze hangt aan de speler.

export type WisselSoort = 'juni' | 'vrij' | 'inactief'
export type WisselStatus = 'wacht_club' | 'wacht_federatie' | 'goedgekeurd' | 'uitgevoerd' | 'geweigerd' | 'ingetrokken'
export const WISSEL_LOPEND: readonly WisselStatus[] = ['wacht_club', 'wacht_federatie', 'goedgekeurd']
export const WISSEL_STATUS_LABEL: Record<WisselStatus, string> = {
  wacht_club: 'Bij de vorige club',
  wacht_federatie: 'Bij de federatie',
  goedgekeurd: 'Goedgekeurd',
  uitgevoerd: 'Overgestapt',
  geweigerd: 'Geweigerd',
  ingetrokken: 'Ingetrokken',
}
export const WISSEL_SOORT_LABEL: Record<WisselSoort, string> = { juni: 'Opzegging in juni', vrij: 'Vrijgave door de club', inactief: 'Vorige club gestopt' }

/** Kan een brief met deze postdatum nog dienen? Enkel van dit jaar of het vorige, in juni, en niet in de toekomst. */
export function briefBezwaar(datum: string, vandaag: string = dateStrBE()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) return 'Vul de datum van de poststempel in.'
  if (datum.slice(5, 7) !== '06') return 'De brief moet tussen 1 en 30 juni verstuurd zijn.'
  if (datum > vandaag) return 'Die datum ligt nog in de toekomst.'
  // Een brief van vorig jaar is al uitgewerkt op 1 juli van dat jaar; tot de zomer erna kan hij nog verwerkt worden.
  if (Number(vandaag.slice(0, 4)) - Number(datum.slice(0, 4)) > 1 || (datum.slice(0, 4) !== vandaag.slice(0, 4) && vandaag.slice(5) >= '06-01')) return 'Die brief is te oud.'
  return null
}

/** Vanaf wanneer telt de wissel? Juni: 1 juli van dat jaar. Anders de dag van de beslissing. */
export const ingangVan = (soort: WisselSoort, brief: string | null, beslist: string): string => (soort === 'juni' && brief ? (`${brief.slice(0, 4)}-07-01` > beslist ? `${brief.slice(0, 4)}-07-01` : beslist) : beslist)

export const isJuni = (vandaag: string = dateStrBE()): boolean => vandaag.slice(5, 7) === '06'
/** Zoveel dagen heeft de vorige club om te antwoorden voor ze een herinnering krijgt. */
export const HERINNER_NA_DAGEN = 7
