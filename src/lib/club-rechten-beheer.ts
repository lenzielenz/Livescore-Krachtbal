import type { Payload } from 'payload'

import { hasRole, type UserRole, userRoles } from './access'
import { type ClubRecht, isClubRecht, leesRechten, rechtenVan, schrijfRechten } from './club-rechten'
import { wisClubUit } from './club-rechten-server'
import { meld, relId } from './meldingen'
import type { Uitkomst } from './wie-komt'

// De bovenste trap: wat mag elke club, en wie beheert ze? Enkel de federatie (/beheer/rechten, /api/federatie/rechten).

export type Mens = { id: number; naam: string; email: string }
export type ClubMetRechten = { id: number; naam: string; ploegen: number; uit: ClubRecht[]; beheerders: Mens[]; /** Wie kreeg wat van zijn club. */ leden: (Mens & { rechten: ClubRecht[] })[]; /** Accounts van de club die beheerder kunnen worden. */ anderen: Mens[] }

const mens = (u: { id: unknown; name?: unknown; email?: unknown }): Mens => ({ id: Number(u.id), naam: String(u.name || u.email || 'Zonder naam'), email: String(u.email ?? '') })

export async function clubsMetRechten(payload: Payload): Promise<ClubMetRechten[]> {
  const [clubs, teams, users] = await Promise.all([
    payload.find({ collection: 'clubs', where: { analyseOnly: { not_equals: true } }, select: { name: true, rechtenUit: true }, sort: 'name', depth: 0, limit: 500, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'teams', where: { analyseOnly: { not_equals: true } }, select: { club: true }, depth: 0, limit: 3000, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'users', where: { club: { exists: true } }, select: { name: true, email: true, roles: true, club: true, clubRechten: true, clubUit: true }, sort: 'name', depth: 0, limit: 5000, pagination: false, overrideAccess: true }),
  ])
  const ploegen = new Map<number, number>()
  for (const t of teams.docs) ploegen.set(relId(t.club) ?? 0, (ploegen.get(relId(t.club) ?? 0) ?? 0) + 1)
  return clubs.docs.map((c) => {
    const id = Number(c.id)
    const hier = users.docs.filter((u) => relId(u.club) === id)
    return {
      id,
      naam: String(c.name ?? ''),
      ploegen: ploegen.get(id) ?? 0,
      uit: leesRechten(c.rechtenUit),
      beheerders: hier.filter((u) => hasRole(u, 'club-beheerder')).map(mens),
      leden: hier.filter((u) => !hasRole(u, 'club-beheerder') && hasRole(u, 'club-medewerker')).map((u) => ({ ...mens(u), rechten: rechtenVan(u) })),
      anderen: hier.filter((u) => !userRoles(u).some((r) => r === 'club-beheerder' || r === 'admin' || r === 'federatie')).map(mens),
    }
  })
}

const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })

/** Eén recht aan of uit, voor één club of voor allemaal. */
export async function zetClubRecht(payload: Payload, clubs: number[] | 'alle', recht: unknown, aan: boolean): Promise<Uitkomst | null> {
  if (!isClubRecht(recht)) return null
  const res = await payload.find({ collection: 'clubs', where: { and: [{ analyseOnly: { not_equals: true } }, ...(clubs === 'alle' ? [] : [{ id: { in: clubs.length ? clubs : [-1] } }])] }, select: { rechtenUit: true }, depth: 0, limit: 1000, pagination: false, overrideAccess: true })
  if (clubs !== 'alle' && res.docs.length !== clubs.length) return fout(404, 'Club niet gevonden.')
  for (const c of res.docs) {
    const uit = leesRechten(c.rechtenUit)
    if (uit.includes(recht) !== aan) continue
    const nieuw = aan ? uit.filter((r) => r !== recht) : [...uit, recht]
    await payload.update({ collection: 'clubs', id: c.id, data: { rechtenUit: schrijfRechten(nieuw) || null }, depth: 0, overrideAccess: true, context: { zonderPlaats: true } })
  }
  wisClubUit()
  return { ok: true }
}

/** Iemand van de club wordt beheerder, of is het niet meer. Een nieuw adres uitnodigen: /api/federatie/clubs. */
export async function zetBeheerder(payload: Payload, wie: unknown, userId: number, clubId: number, aan: boolean): Promise<Uitkomst> {
  const u = await payload.findByID({ collection: 'users', id: userId, depth: 0, disableErrors: true, overrideAccess: true })
  if (!u || relId(u.club) !== clubId) return fout(404, 'Dit account hoort niet bij die club.')
  const rollen = userRoles(u)
  if (rollen.some((r) => r === 'admin' || r === 'federatie') && (aan || !hasRole(wie, 'admin'))) return fout(409, 'Dit account heeft een federatie- of adminrol; wijzig het via Accounts.')
  if (rollen.includes('club-beheerder') === aan) return { ok: true }
  const rest = rollen.filter((r) => r !== 'club-beheerder' && r !== 'club-medewerker' && r !== 'club-lid' && r !== 'viewer')
  // De rol clublid komt er vanzelf weer bij (lib/clublid.ts).
  await payload.update({ collection: 'users', id: userId, data: { roles: (aan ? [...rest, 'club-beheerder'] : rest) as UserRole[], clubRechten: null }, depth: 0, overrideAccess: true })
  if (aan) await meld(payload, [userId], { titel: '🔑 Je beheert nu je club', tekst: 'Geef je leden hun rechten.', url: '/beheer/club-team' }).catch(() => 0)
  return { ok: true }
}
