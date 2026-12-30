import type { Payload } from 'payload'

import { AGE_CATEGORIES, categorieVoorGeboortedatum } from './age-categories'
import { clubFunctiesVan, functieTeamIds } from './club-functies'
import { getSeasonStartYear } from './matchsheet-data'
import { relId } from './meldingen'
import { isVolledigeNaam, OFFICIAL_FUNCTIE_KEYS, OFFICIAL_TAAK, officialKant } from './officials-rules'
import type { Reeks } from './reeksen'
import type { Kant } from './wedstrijd-selectie'

// Wie kan er aan de tafel zitten, aan de lijn staan of coachen? De leden en accounts van de club, en wie het op een vorig
// blad al deed (vaak een ouder zonder account). Enkel namen, en enkel voor de scheidsrechter en de federatie.

export type KantNamen = {
  /** Iedereen van de club die official mag zijn, op naam. */
  namen: string[]
  /** Per taak wie ze al deed, het vaakst eerst. */
  vaak: Record<string, string[]>
  /** De coach van deze ploeg, als het er precies één is. */
  coach: string | null
}

const schoon = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()

export async function officialsNamen(payload: Payload, matchId: number): Promise<Record<Kant, KantNamen> | null> {
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, disableErrors: true, overrideAccess: true })
  if (!match) return null
  const jaar = (await getSeasonStartYear(payload)) ?? new Date().getFullYear()
  const van = async (t: unknown): Promise<KantNamen> => {
    const team = t && typeof t === 'object' ? (t as { id: number; club?: unknown }) : null
    const club = relId(team?.club)
    if (!team || club == null) return { namen: [], vaak: {}, coach: null }
    const [leden, accounts, bladen] = await Promise.all([
      payload.find({ collection: 'players', where: { and: [{ 'team.club': { equals: club } }, { actief: { not_equals: false } }, { analyseOnly: { not_equals: true } }] }, select: { name: true, birthDate: true }, sort: 'name', depth: 0, limit: 2000, pagination: false, overrideAccess: true }),
      payload.find({ collection: 'users', where: { club: { equals: club } }, select: { name: true, roles: true, clubFuncties: true, functieTeams: true, club: true }, sort: 'name', depth: 0, limit: 2000, pagination: false, overrideAccess: true }),
      payload.find({ collection: 'matchsheets', where: { and: [{ or: [{ 'match.homeTeam.club': { equals: club } }, { 'match.awayTeam.club': { equals: club } }] }, { match: { not_equals: matchId } }] }, select: { match: true, officials: true }, sort: '-updatedAt', depth: 2, limit: 60, pagination: false, overrideAccess: true }),
    ])
    // Officials zijn minstens U18 (Wedstrijdblad_invullen.pdf); zonder geboortedatum weten we het niet, dus blijft hij staan.
    const oud = (d: string | null | undefined) => {
      const cat = categorieVoorGeboortedatum(d, jaar)
      return !cat || AGE_CATEGORIES.indexOf(cat) >= AGE_CATEGORIES.indexOf('U18')
    }
    const keer = new Map<string, Map<string, number>>()
    for (const b of bladen.docs) {
      const m = b.match && typeof b.match === 'object' ? b.match : null
      if (!m) continue
      for (const k of OFFICIAL_FUNCTIE_KEYS) {
        const naam = schoon(b.officials?.[k])
        const ploeg = officialKant(k, m.reeks as Reeks) === 'home' ? m.homeTeam : m.awayTeam
        if (!isVolledigeNaam(naam) || relId((ploeg as { club?: unknown } | null)?.club) !== club) continue
        const taak = keer.get(OFFICIAL_TAAK[k]) ?? new Map<string, number>()
        taak.set(naam, (taak.get(naam) ?? 0) + 1)
        keer.set(OFFICIAL_TAAK[k], taak)
      }
    }
    const vaak = Object.fromEntries([...keer].map(([taak, m]) => [taak, [...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n)]))
    const coaches = [...new Set(accounts.docs.filter((u) => clubFunctiesVan(u).includes('coach') && functieTeamIds(u).has(String(team.id))).map((u) => schoon(u.name)).filter(isVolledigeNaam))]
    vaak.Coach = [...new Set([...coaches, ...(vaak.Coach ?? [])])]
    const namen = [...leden.docs.filter((p) => oud(p.birthDate)).map((p) => schoon(p.name)), ...accounts.docs.map((u) => schoon(u.name)), ...Object.values(vaak).flat()]
    return { namen: [...new Set(namen.filter(isVolledigeNaam))].sort((a, b) => a.localeCompare(b, 'nl')), vaak, coach: coaches.length === 1 ? coaches[0]! : null }
  }
  const [home, away] = await Promise.all([van(match.homeTeam), van(match.awayTeam)])
  return { home, away }
}
