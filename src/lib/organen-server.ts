import type { Payload } from 'payload'

import { hasRole, isFederationLevel, userClubId } from './access'
import { type Kijker, NIEMAND } from './documenten'
import { meld, relId } from './meldingen'
import { leesLeden, type Orgaan, organenLijst, STANDAARD_ORGANEN } from './organen'
import { slugVan } from './paginas'
import { eigenSpelers, type Uitkomst } from './wie-komt'

export async function laadOrganen(payload: Payload): Promise<Orgaan[]> {
  const res = await payload.find({ collection: 'organen', sort: 'createdAt', limit: 60, pagination: false, depth: 0, overrideAccess: true })
  return organenLijst(res.docs)
}

/** Wie kijkt er? Bepaalt welke vergaderingen en documenten iemand ziet (lib/documenten.ts). */
export async function kijkerVan(payload: Payload, user: { id?: unknown } | null | undefined, organen?: Orgaan[]): Promise<Kijker> {
  const mij = relId(user?.id)
  if (!user || mij == null) return NIEMAND
  const spelers = eigenSpelers(user)
  const ploegen = spelers.length ? (await payload.find({ collection: 'players', where: { id: { in: spelers } }, select: { team: true }, depth: 1, limit: spelers.length, overrideAccess: true })).docs : []
  const leden = ploegen.map((p) => relId((p.team as { club?: unknown } | null)?.club)).filter((c): c is number => c != null)
  return {
    ingelogd: true,
    fed: isFederationLevel(user as never),
    club: hasRole(user as never, 'club-beheerder', 'club-medewerker') ? relId(userClubId(user as never)) : null,
    leden: [...new Set(leden)],
    organen: (organen ?? (await laadOrganen(payload))).filter((o) => o.leden.some((l) => l.u === mij)).map((o) => o.code),
  }
}

/** Een comité bewaren, toevoegen of (een zelf toegevoegd) verwijderen. De route controleerde al: de federatie. */
export async function orgaanDoen(payload: Payload, b: Record<string, unknown>): Promise<Uitkomst | null> {
  const naam = String(b.naam ?? '').trim().slice(0, 100)
  const nieuw = !b.code
  const code = slugVan(String(b.code || naam)).slice(0, 30)
  if (!code) return { ok: false, status: 400, error: 'Geef een naam.' }
  const alle = await laadOrganen(payload)
  const was = alle.find((o) => o.code === code)
  const rij = (await payload.find({ collection: 'organen', where: { code: { equals: code } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]

  if (b.actie === 'weg') {
    if (!was?.eigen || !rij) return { ok: false, status: 409, error: 'Dit comité hoort er vast bij.' }
    const gebruikt = await Promise.all((['vergaderingen', 'documenten'] as const).map((collection) => payload.count({ collection, where: { orgaan: { equals: code } }, overrideAccess: true })))
    if (gebruikt.some((g) => g.totalDocs)) return { ok: false, status: 409, error: 'Er zijn nog verslagen van dit comité.' }
    await payload.delete({ collection: 'organen', id: rij.id, overrideAccess: true })
    return { ok: true }
  }
  if (b.actie !== 'bewaar') return null
  if (!naam) return { ok: false, status: 400, error: 'Geef een naam.' }
  if (nieuw && was) return { ok: false, status: 409, error: 'Dit comité bestaat al.' }
  if (!nieuw && !was) return { ok: false, status: 404, error: 'Dit comité bestaat niet meer.' }

  // Het account van een lid komt binnen als e-mailadres: zo kan de federatie iemand koppelen zonder een lijst van alle accounts.
  const ruw = (Array.isArray(b.leden) ? b.leden : []).filter((l) => l && typeof l === 'object') as Record<string, unknown>[]
  const mailVan = (l: Record<string, unknown>) => (typeof l.mail === 'string' ? l.mail.trim().toLowerCase() : '')
  const mails = [...new Set(ruw.map(mailVan).filter(Boolean))].slice(0, 40)
  const accounts = mails.length ? new Map((await payload.find({ collection: 'users', where: { email: { in: mails } }, select: { email: true }, depth: 0, limit: mails.length, overrideAccess: true })).docs.map((u) => [String(u.email).toLowerCase(), Number(u.id)])) : new Map<string, number>()
  const onbekend = mails.find((m) => !accounts.has(m))
  if (onbekend) return { ok: false, status: 400, error: `Geen account met ${onbekend}.` }
  const leden = leesLeden(ruw.map((l) => ({ ...l, u: accounts.get(mailVan(l)) ?? null })))
  const data = {
    code,
    naam,
    kort: String(b.kort ?? '').trim().slice(0, 24) || STANDAARD_ORGANEN.find((s) => s.code === code)?.kort || naam.slice(0, 24),
    leden,
    publiek: b.publiek !== false,
  }
  if (rij) await payload.update({ collection: 'organen', id: rij.id, data, overrideAccess: true })
  else await payload.create({ collection: 'organen', data, overrideAccess: true })
  const al = new Set(was?.leden.map((l) => l.u))
  await meld(payload, leden.map((l) => l.u).filter((u) => u != null && !al.has(u)), { titel: `Je zit nu in ${naam}`, tekst: 'Je ziet de vergaderingen en verslagen.', url: '/vergaderingen' }).catch(() => 0)
  return { ok: true }
}

/** Een verwijderd account uit de comités halen; de naam blijft staan. */
export async function uitOrganen(payload: Payload, userId: number): Promise<void> {
  const res = await payload.find({ collection: 'organen', limit: 60, pagination: false, depth: 0, overrideAccess: true })
  for (const o of res.docs) {
    const leden = leesLeden(o.leden)
    if (leden.some((l) => l.u === userId)) await payload.update({ collection: 'organen', id: o.id, data: { leden: leden.map((l) => (l.u === userId ? { ...l, u: null } : l)) }, overrideAccess: true })
  }
}
