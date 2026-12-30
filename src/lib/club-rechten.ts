import { hasRole, isFederationLevel, userClubId } from './access'

// Rechten in trappen: de federatie geeft rechten aan een club, en de club geeft ze door aan haar leden.
//
//   federatie   zet per club aan of uit wat die club mag (clubs.rechtenUit), en kiest wie ze beheert
//   club        de clubbeheerder heeft alles wat zijn club heeft, en deelt het per lid uit (users.clubRechten)
//   lid         heeft enkel wat hij kreeg, en nooit meer dan zijn club
//
// Een lid met minstens één recht draagt de rol club-medewerker. Staat er bij hem geen keuze (accounts van vroeger), dan
// heeft hij alles van de club behalve het uitdelen zelf. Coach, trainer en jeugdverantwoordelijke zijn functies per
// ploeg (lib/club-functies.ts); ook die reiken niet verder dan wat de club mag.
//
// Puur. `clubUit` (wat de federatie bij de club uitzette) hangt de server aan elk account: collections/Users.ts.

export type ClubRecht = 'wedstrijden' | 'leden' | 'geld' | 'bestuur' | 'nieuws' | 'schermen'

export const CLUB_RECHTEN: { key: ClubRecht; label: string; wat: string }[] = [
  { key: 'wedstrijden', label: 'Wedstrijden', wat: 'Opstelling, aantekenen, verplaatsen' },
  { key: 'leden', label: 'Leden', wat: 'Leden, ploegen, attesten, clubwissel' },
  { key: 'geld', label: 'Geld', wat: 'Lidgeld, facturen, boetes, bestellen' },
  { key: 'bestuur', label: 'Bestuur', wat: 'Inschrijving, vergaderingen, documenten' },
  { key: 'nieuws', label: 'Nieuws', wat: 'Nieuws, nieuwsbrief, pronostiek' },
  { key: 'schermen', label: 'Schermen', wat: 'Veldscherm, kantine, tv' },
]
const SLEUTELS = CLUB_RECHTEN.map((r) => r.key)
export const isClubRecht = (v: unknown): v is ClubRecht => SLEUTELS.includes(v as ClubRecht)

/** Een lijst zoals ze in de databank staat ("leden,geld"), altijd in dezelfde volgorde. */
export function leesRechten(v: unknown): ClubRecht[] {
  const ruw = Array.isArray(v) ? v.map(String) : String(v ?? '').split(',').map((x) => x.trim())
  return SLEUTELS.filter((k) => ruw.includes(k))
}
export const schrijfRechten = (r: readonly ClubRecht[]): string => leesRechten([...r]).join(',')

/** Heeft de club van deze gebruiker dit recht van de federatie? */
export const clubHeeft = (user: unknown, recht: ClubRecht): boolean => !leesRechten((user as { clubUit?: unknown } | null)?.clubUit).includes(recht)

/** Mag deze gebruiker dit in zijn eigen club? De federatie zelf staat hier los van: die kijken de pagina's apart na. */
export function magInClub(user: unknown, recht: ClubRecht): boolean {
  if (userClubId(user) == null || !clubHeeft(user, recht)) return false
  if (hasRole(user, 'club-beheerder')) return true
  if (!hasRole(user, 'club-medewerker')) return false
  const gekregen = leesRechten((user as { clubRechten?: unknown }).clubRechten)
  return !gekregen.length || gekregen.includes(recht)
}

/** De club waarin hij dit mag, of null. */
export function clubMet(user: unknown, recht: ClubRecht): number | null {
  if (!magInClub(user, recht)) return null
  const id = Number(userClubId(user))
  return Number.isFinite(id) ? id : null
}

/** Alles wat hij in zijn club mag. */
export const rechtenVan = (user: unknown): ClubRecht[] => SLEUTELS.filter((r) => magInClub(user, r))

/** Wat de club van deze gebruiker heeft, en dus kan doorgeven. */
export const rechtenVanClub = (user: unknown): ClubRecht[] => SLEUTELS.filter((r) => clubHeeft(user, r))

/** De federatie die in haar eigen club rondloopt, heeft er alles wat de club heeft. */
export const rechtenInMenu = (user: unknown): ClubRecht[] => (isFederationLevel(user) && userClubId(user) != null ? rechtenVanClub(user) : rechtenVan(user))

const opsom = (l: string[]) => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} en ${l[l.length - 1]}`)
const namen = (r: readonly ClubRecht[]) => CLUB_RECHTEN.filter((x) => r.includes(x.key)).map((x) => x.label.toLowerCase())

/** "Leden en geld", voor onder een naam. */
export function rechtenZin(r: readonly ClubRecht[]): string {
  const l = namen(r)
  if (l.length === CLUB_RECHTEN.length) return 'Alles'
  const t = opsom(l)
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Wat een club mag, vanuit wat ze niet mag: "Alles", "Geen geld en nieuws", "Leden". */
export function clubZin(uit: readonly ClubRecht[]): string {
  if (!uit.length) return 'Alles'
  return uit.length <= CLUB_RECHTEN.length / 2 ? `Geen ${opsom(namen(uit))}` : rechtenZin(SLEUTELS.filter((k) => !uit.includes(k))) || 'Niets'
}
