import type { Payload } from 'payload'

import { hasRole, isFederationLevel, userClubId, userPlayerId, userRoles } from './access'
import { magInClub } from './club-rechten'
import { isAssignedReferee, refereeMayHandleMatch, type AuthedUser } from './api-auth'
import { magOpstellingVoor } from './club-functies'

// Wie mag het wedstrijdblad (de PDF) van een wedstrijd bekijken en afdrukken? Wie bij die wedstrijd
// betrokken is: de federatie en de scheidsrechters, de staf van beide clubs, de coaches van beide
// ploegen, en elke speler die op het blad staat (zo ook de kapiteins die aftekenden). Een buitenstaander
// niet: op het blad staan namen, geboortejaren niet, maar wel handtekeningen.

const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

/** Puur: beslist uit de gebruiker en de (al opgehaalde) wedstrijd en lineups. */
export function magWedstrijdbladZienVoor(
  user: unknown,
  w: { home: { id: number; club: number | null; category?: string | null }; away: { id: number; club: number | null; category?: string | null }; spelers: number[] },
): boolean {
  if (!user) return false
  if (isFederationLevel(user) || hasRole(user, 'scheidsrechter')) return true
  const eigenClub = userClubId(user)
  if (magInClub(user, 'wedstrijden') && eigenClub != null && [w.home.club, w.away.club].some((c) => c != null && String(c) === String(eigenClub))) return true
  if ([w.home, w.away].some((t) => magOpstellingVoor(user, t))) return true
  const speler = relId(userPlayerId(user))
  return speler != null && w.spelers.includes(speler)
}

export async function magWedstrijdbladZien(payload: Payload, user: unknown, matchId: number | string): Promise<boolean> {
  if (!user) return false
  if (isFederationLevel(user) || hasRole(user, 'scheidsrechter')) return true
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, overrideAccess: true }).catch(() => null)
  if (!match) return false
  const sheet = (await payload.find({ collection: 'matchsheets', where: { match: { equals: Number(matchId) } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  const team = (t: unknown) => ({
    id: relId(t) ?? -1,
    club: t && typeof t === 'object' ? relId((t as { club?: unknown }).club) : null,
    category: t && typeof t === 'object' ? String((t as { category?: unknown }).category ?? '') : null,
  })
  const spelers = [...((sheet?.homeLineup ?? []) as { player?: unknown }[]), ...((sheet?.awayLineup ?? []) as { player?: unknown }[])]
    .map((r) => relId(r.player))
    .filter((x): x is number => x != null)
  return magWedstrijdbladZienVoor(user, { home: team(match.homeTeam), away: team(match.awayTeam), spelers })
}

/**
 * Mag deze gebruiker de opmerkingen op het blad lezen? Daar staan kwetsuren met naam in. Wie het blad mag zien, behalve
 * een scheidsrechter van een andere wedstrijd (tenzij hij ook speler of staf van een van beide ploegen is).
 */
export async function magOpmerkingenZien(payload: Payload, user: unknown, matchId: number | string): Promise<boolean> {
  if (!user) return false
  if (isFederationLevel(user) || !hasRole(user, 'scheidsrechter')) return magWedstrijdbladZien(payload, user, matchId)
  if (await isAssignedReferee(payload, user as AuthedUser, matchId)) return true
  return magWedstrijdbladZien(payload, { ...(user as object), roles: userRoles(user).filter((r) => r !== 'scheidsrechter') }, matchId)
}

export const ONDERTEKENAARS = ['kapiteinThuis', 'kapiteinUit', 'scheidsrechter'] as const
export type Ondertekenaar = (typeof ONDERTEKENAARS)[number]

/**
 * Welke handtekeningen kan deze gebruiker op zijn toestel laten zetten (AUDIT §5: elke handtekening hoort bij de juiste
 * persoon)? Het scherm toont enkel die, en de sign-route weigert de rest.
 * - alles: de toegewezen (of backup-)scheidsrechter, want de kapiteins tekenen op zijn toestel, en de federatie;
 * - de kapitein van een kant: iemand van die club (staf, de coach van die ploeg, een account met de rol kapitein), of een
 *   speler die op het blad van die kant staat.
 * `match` met de ploegen opgehaald (depth 1 of meer).
 */
export async function magTekenenVoor(
  payload: Payload,
  user: unknown,
  match: { id: number | string; homeTeam?: unknown; awayTeam?: unknown },
  sheet: { homeLineup?: unknown; awayLineup?: unknown },
): Promise<Ondertekenaar[]> {
  if (!user) return []
  if (isFederationLevel(user) || (hasRole(user, 'scheidsrechter') && (await refereeMayHandleMatch(payload, user as AuthedUser, match.id)))) return [...ONDERTEKENAARS]
  const speler = relId(userPlayerId(user))
  const kant = (t: unknown, rijen: unknown): boolean => {
    if (speler != null && (Array.isArray(rijen) ? rijen : []).some((r) => relId((r as { player?: unknown }).player) === speler)) return true
    if (!t || typeof t !== 'object') return false
    const team = t as { id: number; club?: unknown; category?: string | null }
    const club = relId(team.club)
    if (club == null || String(userClubId(user) ?? '') !== String(club)) return false
    return magInClub(user, 'wedstrijden') || hasRole(user, 'kapitein') || magOpstellingVoor(user, { id: team.id, club: team.club as number, category: team.category })
  }
  return [...(kant(match.homeTeam, sheet.homeLineup) ? ['kapiteinThuis' as const] : []), ...(kant(match.awayTeam, sheet.awayLineup) ? ['kapiteinUit' as const] : [])]
}
