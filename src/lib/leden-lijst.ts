import type { RegistratieIcoon } from './registratie'

// De ledenlijst van een club, ook met 500 namen: zoeken en filteren. Puur en getest; het scherm staat in
// club/leden/ClubLeden.tsx.

export type LedenStand = 'todo' | 'klaar' | 'wacht' | 'ok' | 'lid' | 'inactief'
export type LedenFilter = 'alle' | LedenStand | 'keuring'
export type LijstLid = { id: number; naam: string; nr: number; stand: LedenStand; keuring: boolean; functies: string[]; zoek: string }

export const LEDEN_FILTERS: { sleutel: LedenFilter; label: string }[] = [
  { sleutel: 'alle', label: 'Alle leden' },
  { sleutel: 'todo', label: 'Aan te vullen' },
  { sleutel: 'klaar', label: 'Klaar om in te dienen' },
  { sleutel: 'wacht', label: 'Bij de federatie' },
  { sleutel: 'ok', label: 'Mag spelen' },
  { sleutel: 'keuring', label: 'Keuring verloopt' },
  { sleutel: 'lid', label: 'Speelt niet' },
  { sleutel: 'inactief', label: 'Niet actief' },
]
export const isLedenFilter = (v: unknown): v is LedenFilter => LEDEN_FILTERS.some((f) => f.sleutel === v)

/** Volledig en nog niet ingediend is "klaar"; wat de federatie afkeurde, moet de club eerst rechtzetten. */
export function ledenStand(toon: RegistratieIcoon['toon'], actief: boolean, mist: number): LedenStand {
  if (!actief) return 'inactief'
  if (toon === 'todo') return mist ? 'todo' : 'klaar'
  return toon === 'fout' ? 'todo' : toon
}

export const kaal = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** Elk getypt stukje moet ergens beginnen: "jan pee" vindt Jan Peeters, "12" zijn rugnummer, "u18" zijn ploeg. */
export function filterLeden<T extends LijstLid>(leden: T[], v: { zoek: string; filter: LedenFilter; functie: string | null }): T[] {
  const q = kaal(v.zoek).split(/\s+/).filter(Boolean)
  return leden.filter((l) => {
    if (v.filter !== 'alle' && !(v.filter === 'keuring' ? l.keuring : l.stand === v.filter)) return false
    if (v.functie && !l.functies.includes(v.functie)) return false
    const woorden = q.length ? l.zoek.split(' ') : []
    return q.every((d) => String(l.nr) === d || woorden.some((w) => w.startsWith(d)))
  })
}

export function telLeden(leden: LijstLid[]): Record<LedenFilter, number> {
  const t: Record<LedenFilter, number> = { alle: leden.length, todo: 0, klaar: 0, wacht: 0, ok: 0, keuring: 0, lid: 0, inactief: 0 }
  for (const l of leden) {
    t[l.stand] += 1
    if (l.keuring) t.keuring += 1
  }
  return t
}
