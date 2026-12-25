import type { Access, Where } from 'payload'

import { hasRole, isFederationLevel, userClubId } from './access'
import { relId } from './meldingen'

// Trainingen, metingen en doelen gaan over (vaak minderjarige) spelers. Rechtstreeks in de databank ziet en
// wijzigt de staf enkel die van haar eigen club; een lid of ouder leest enkel zijn eigen metingen. De schermen en
// routes onder /beheer/training controleren zelf en werken met overrideAccess.

const stafClub = (user: unknown): number | null => (hasRole(user, 'club-beheerder', 'club-medewerker') ? relId(userClubId(user)) : null)

/** Records met een eigen clubveld (trainingen). */
export const vanEigenClub: Access = ({ req }) => {
  if (isFederationLevel(req.user)) return true
  const club = stafClub(req.user)
  return club != null ? { club: { equals: club } } : false
}

/** Records van één speler (metingen, doelen). */
const vanSpeler = (lezen: boolean): Access => ({ req }) => {
  if (isFederationLevel(req.user)) return true
  const of: Where[] = []
  const club = stafClub(req.user)
  if (club != null) of.push({ 'speler.team.club': { equals: club } })
  if (lezen) {
    const u = req.user as { player?: unknown; kinderen?: unknown[] | null } | null
    const eigen = [u?.player, ...(u?.kinderen ?? [])].map(relId).filter((x): x is number => x != null)
    if (eigen.length) of.push({ speler: { in: eigen } })
  }
  return of.length ? { or: of } : false
}
export const spelerLezen = vanSpeler(true)
export const spelerWijzigen = vanSpeler(false)
