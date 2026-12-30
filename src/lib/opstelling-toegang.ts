import type { Payload } from 'payload'

import { hasRole, isFederationLevel } from './access'
import { type AuthedUser, refereeMayHandleMatch } from './api-auth'
import { magOpstellingVoor } from './club-functies'
import type { Kant } from './wedstrijd-selectie'

// Wie mag aan de opstelling van één kant? Gedeeld door de opstelling zelf en door het rugnummer.

/** Federatie, of de scheidsrechter van deze wedstrijd (toegewezen/backup, of elke bij geen toewijzing). */
export async function isScheidsrechterVan(payload: Payload, user: AuthedUser | null, matchId: string | number): Promise<boolean> {
  if (isFederationLevel(user)) return true
  return hasRole(user, 'scheidsrechter') && (await refereeMayHandleMatch(payload, user, matchId))
}

/**
 * Federatie en scheidsrechter altijd; de clubstaf voor de kant van de eigen club, een coach voor zijn ploegen, de
 * jeugdverantwoordelijke voor de jeugdploegen (lib/club-functies.ts). Ook LEZEN is zo afgeschermd: de lijst zegt per
 * speler waarom hij niet mag spelen (medisch attest, doktersverbod, knipjes).
 */
export async function magOpstellingVan(payload: Payload, user: AuthedUser | null, matchId: string | number, kant: Kant): Promise<boolean> {
  if (!user) return false
  if (await isScheidsrechterVan(payload, user, matchId)) return true
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
  const teamId = match ? (kant === 'home' ? match.homeTeam : match.awayTeam) : null
  const team = teamId != null ? await payload.findByID({ collection: 'teams', id: typeof teamId === 'object' ? teamId.id : teamId, depth: 0 }).catch(() => null) : null
  return Boolean(team && magOpstellingVoor(user, { id: team.id, club: team.club, category: team.category }))
}
