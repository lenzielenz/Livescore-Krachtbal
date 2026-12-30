import type { Payload } from 'payload'

import { hasRole } from './access'
import { type ClubRecht, magInClub } from './club-rechten'
import { IN_PLOEG } from './indeling'
import { sendPushToUsers } from './push'

// Meldingen aan personen: een rij in de meldingenbox (🔔, /meldingen) én een push als die aan staat.
// Gebruikt voor de medische kaart, de registratie en andere "de andere partij moet het weten".

export type Melding = { titel: string; tekst?: string; url?: string; sleutel?: string }

const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

export async function meld(payload: Payload, userIds: (number | null | undefined)[], m: Melding): Promise<number> {
  const ids = [...new Set(userIds.filter((u): u is number => u != null))]
  for (const user of ids) {
    await payload.create({ collection: 'meldingen', data: { user, titel: m.titel, tekst: m.tekst, url: m.url, gelezen: false, sleutel: m.sleutel }, overrideAccess: true })
  }
  if (ids.length) void sendPushToUsers(payload, ids, { title: m.titel, body: m.tekst ?? '', url: m.url }).catch(() => null)
  return ids.length
}

/**
 * Eén keer melden: bestaat er al een melding met deze sleutel (voor wie dan ook), dan gebeurt er niets.
 * Voor herinneringen die een dagelijkse taak verstuurt (lib/termijnen.ts). Geeft het aantal ontvangers.
 */
export async function meldEenmalig(payload: Payload, userIds: (number | null | undefined)[], m: Melding & { sleutel: string }): Promise<number> {
  const al = await payload.count({ collection: 'meldingen', where: { sleutel: { equals: m.sleutel } }, overrideAccess: true })
  if (al.totalDocs > 0) return 0
  return meld(payload, userIds, m)
}

/** De accounts die een club leiden. Met een recht: enkel wie dat in de club heeft; heeft niemand het, dan de beheerders. */
export async function clubStaf(payload: Payload, clubId: number | null, recht?: ClubRecht): Promise<number[]> {
  if (clubId == null) return []
  const res = await payload.find({
    collection: 'users',
    where: { and: [{ club: { equals: clubId } }, { or: [{ roles: { contains: 'club-beheerder' } }, { roles: { contains: 'club-medewerker' } }] }] },
    depth: 0,
    limit: 100,
    overrideAccess: true,
  })
  const met = recht ? res.docs.filter((u) => magInClub(u, recht)) : res.docs
  return (met.length ? met : res.docs.filter((u) => hasRole(u, 'club-beheerder'))).map((u) => Number(u.id))
}

/** De account(s) bij dit spelersdossier: het lid zelf en, voor een jeugdspeler, zijn ouder(s). */
export async function accountsVanSpeler(payload: Payload, playerId: number): Promise<number[]> {
  const res = await payload.find({
    collection: 'users',
    where: { or: [{ player: { equals: playerId } }, { kinderen: { in: [playerId] } }] },
    depth: 0,
    limit: 10,
    overrideAccess: true,
  })
  return res.docs.map((u) => Number(u.id))
}

/** Alle accounts bij een ploeg: haar actieve spelers en hun ouders. Gewone leden spelen niet mee. */
export async function accountsVanPloegen(payload: Payload, teamIds: number[]): Promise<number[]> {
  if (!teamIds.length) return []
  const spelers = await payload.find({ collection: 'players', where: { and: [{ team: { in: teamIds } }, ...IN_PLOEG, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }] }, select: { name: true }, depth: 0, limit: 500, pagination: false, overrideAccess: true })
  const ids = spelers.docs.map((p) => Number(p.id))
  if (!ids.length) return []
  const res = await payload.find({ collection: 'users', where: { or: [{ player: { in: ids } }, { kinderen: { in: ids } }] }, select: { name: true }, depth: 0, limit: 2000, pagination: false, overrideAccess: true })
  return res.docs.map((u) => Number(u.id))
}

export { relId }

/** De accounts van de federatie (voor "de federatie moet het weten"). Is er nog geen, dan de beheerders. */
export async function federatieAccounts(payload: Payload): Promise<number[]> {
  for (const rol of ['federatie', 'admin']) {
    const res = await payload.find({ collection: 'users', where: { roles: { contains: rol } }, depth: 0, limit: 25, overrideAccess: true })
    if (res.docs.length) return res.docs.map((u) => Number(u.id))
  }
  return []
}
