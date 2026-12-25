import type { Payload, Where } from 'payload'

import { withLock } from './async-mutex'
import { formatDateTimeBE } from './datetime'
import { withDbLock } from './db-lock'
import { accountsVanSpeler, meld, relId } from './meldingen'
import { eigenSpelers, komende, ploegenVan, type Uitkomst } from './wie-komt'

// Vervoer en taken rond een wedstrijd, binnen één ploeg.
//   · rijden    bij een uitwedstrijd: een ouder, speler of coach zegt hoeveel plaatsen hij heeft;
//               wie wil, zet zichzelf of zijn kind erbij
//   · taken     wie de ploeg leidt zet er klaar (kantine, tafel…), ouders en spelers nemen er een
// Enkel wie bij de ploeg hoort ziet namen. Alles per wedstrijd onder één slot: nooit meer inzittenden dan
// plaatsen, en nooit iemand in twee auto's.

export type Rit = { id: number; wie: string; mijn: boolean; plaatsen: number; vertrek: string; spelers: { id: number; naam: string }[] }
export type Taak = { id: number; wat: string; aantal: number; wie: string[]; mijn: boolean }
export type Samen = { matchId: number; teamId: number; aftrap: string; wat: string; isUit: boolean; leidt: boolean; eigen: { id: number; naam: string }[]; ritten: Rit[]; taken: Taak[] }

const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : [])
const voornaam = (p: { voornaam?: unknown; name?: unknown } | undefined) => String(p?.voornaam || p?.name || '?')
const opBeurt = (payload: Payload, matchId: number, fn: () => Promise<Uitkomst>) => withLock(`samen:${matchId}`, () => withDbLock(payload, 'samen', matchId, fn))

/** De ploegen waar deze gebruiker bij hoort: die hij leidt, en die van zichzelf en zijn kinderen. */
async function mijnPloegen(payload: Payload, user: unknown) {
  const eigen = eigenSpelers(user)
  const [leidt, spelers] = await Promise.all([
    ploegenVan(payload, user),
    eigen.length ? payload.find({ collection: 'players', where: { and: [{ id: { in: eigen } }, { actief: { not_equals: false } }] }, select: { name: true, voornaam: true, team: true }, depth: 0, limit: 20, overrideAccess: true }).then((r) => r.docs) : [],
  ])
  return { leidt: new Set(leidt.map((p) => p.id)), spelers: spelers.map((p) => ({ id: Number(p.id), naam: voornaam(p), team: relId(p.team) })) }
}

const naam = (t: unknown) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? '?') : '?')

/** Vervoer en taken van mijn komende wedstrijden. `leider`: enkel de ploegen die ik leid (schermen van de club). */
export async function samenVoor(payload: Payload, user: unknown, o: { leider?: boolean; nu?: number } = {}): Promise<Samen[]> {
  const mij = relId((user as { id?: unknown } | null)?.id)
  if (mij == null) return []
  const m = await mijnPloegen(payload, user)
  const teams = [...new Set([...(o.leider ? m.leidt : []), ...(o.leider ? [] : m.spelers.map((s) => s.team).filter((x): x is number => x != null))])]
  const wedstrijden = await komende(payload, teams, o.nu ?? Date.now())
  if (!wedstrijden.length) return []
  const where: Where = { and: [{ match: { in: wedstrijden.map((w) => w.id) } }, { team: { in: teams } }] }
  const [ritten, taken] = await Promise.all([
    payload.find({ collection: 'match-ritten', where, sort: 'id', depth: 0, limit: 5000, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'match-taken', where, sort: 'id', depth: 0, limit: 5000, pagination: false, overrideAccess: true }),
  ])
  const userIds = [...new Set([...ritten.docs.map((r) => relId(r.user)).filter((x): x is number => x != null), ...taken.docs.flatMap((t) => ids(t.wie))])]
  const spelerIds = [...new Set(ritten.docs.flatMap((r) => ids(r.spelers)))]
  const [users, spelers] = await Promise.all([
    userIds.length ? payload.find({ collection: 'users', where: { id: { in: userIds } }, select: { name: true }, depth: 0, limit: userIds.length, overrideAccess: true }) : { docs: [] },
    spelerIds.length ? payload.find({ collection: 'players', where: { id: { in: spelerIds } }, select: { name: true, voornaam: true }, depth: 0, limit: spelerIds.length, overrideAccess: true }) : { docs: [] },
  ])
  const un = new Map(users.docs.map((u) => [Number(u.id), String((u as { name?: unknown }).name || 'Iemand')]))
  const sn = new Map(spelers.docs.map((p) => [Number(p.id), voornaam(p)]))
  return wedstrijden.flatMap((w) =>
    teams
      .filter((t) => t === relId(w.homeTeam) || t === relId(w.awayTeam))
      .map((t) => {
        const hier = (d: { match?: unknown; team?: unknown }) => relId(d.match) === Number(w.id) && relId(d.team) === t
        return {
          matchId: Number(w.id),
          teamId: t,
          aftrap: String(w.date),
          wat: `${naam(w.homeTeam)} – ${naam(w.awayTeam)}`,
          isUit: relId(w.awayTeam) === t,
          leidt: m.leidt.has(t),
          eigen: m.spelers.filter((s) => s.team === t).map(({ id, naam: n }) => ({ id, naam: n })),
          ritten: ritten.docs.filter((r) => hier(r) && un.has(relId(r.user) ?? -1)).map((r) => ({
            id: Number(r.id),
            wie: un.get(relId(r.user)!)!,
            mijn: relId(r.user) === mij,
            plaatsen: r.plaatsen,
            vertrek: r.vertrek ?? '',
            spelers: ids(r.spelers).filter((x) => sn.has(x)).map((x) => ({ id: x, naam: sn.get(x)! })),
          })),
          taken: taken.docs.filter(hier).map((x) => {
            const wie = ids(x.wie).filter((i) => un.has(i))
            return { id: Number(x.id), wat: x.wat, aantal: x.aantal, wie: wie.map((i) => un.get(i)!), mijn: wie.includes(mij) }
          }),
        }
      }),
  )
}

export type SamenActie =
  | { actie: 'rit'; plaatsen: number; vertrek: string }
  | { actie: 'ritweg' }
  | { actie: 'mee'; ritId: number; playerId: number }
  | { actie: 'uitstappen'; playerId: number }
  | { actie: 'taak'; wat: string; aantal: number }
  | { actie: 'taakweg' | 'neem' | 'laat'; taakId: number }

/** Alles wat vervoer of taken wijzigt. */
export async function samenDoen(payload: Payload, user: unknown, matchId: number, teamId: number, a: SamenActie, nu = Date.now()): Promise<Uitkomst> {
  const mij = relId((user as { id?: unknown } | null)?.id)
  const m = await mijnPloegen(payload, user)
  const leidt = m.leidt.has(teamId)
  if (mij == null || (!leidt && !m.spelers.some((s) => s.team === teamId))) return fout(403, 'Je hoort niet bij deze ploeg.')
  const w = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, disableErrors: true, overrideAccess: true })
  if (!w || w.analyseOnly || (relId(w.homeTeam) !== teamId && relId(w.awayTeam) !== teamId)) return fout(404, 'Deze ploeg speelt die wedstrijd niet.')
  if (w.status !== 'scheduled' || !(new Date(String(w.date)).getTime() > nu)) return fout(409, 'Deze wedstrijd is al begonnen.')
  const tekst = `${naam(w.homeTeam)} – ${naam(w.awayTeam)}, ${formatDateTimeBE(String(w.date))}`
  const hier: Where[] = [{ match: { equals: matchId } }, { team: { equals: teamId } }]

  return opBeurt(payload, matchId, async () => {
    if (a.actie === 'rit' || a.actie === 'ritweg' || a.actie === 'mee' || a.actie === 'uitstappen') {
      const ritten = (await payload.find({ collection: 'match-ritten', where: { and: hier }, depth: 0, limit: 200, overrideAccess: true })).docs
      const mijn = ritten.find((r) => relId(r.user) === mij)
      if (a.actie === 'rit') {
        if (relId(w.awayTeam) !== teamId) return fout(409, 'Dit is een thuiswedstrijd.')
        if (!Number.isInteger(a.plaatsen) || a.plaatsen < 1 || a.plaatsen > 8) return fout(400, 'Kies 1 tot 8 plaatsen.')
        if (mijn && ids(mijn.spelers).length > a.plaatsen) return fout(409, 'Er rijden al meer spelers mee.')
        const data = { plaatsen: a.plaatsen, vertrek: a.vertrek.trim().slice(0, 80) }
        if (mijn) await payload.update({ collection: 'match-ritten', id: mijn.id, data, overrideAccess: true })
        else await payload.create({ collection: 'match-ritten', data: { ...data, match: matchId, team: teamId, user: mij, spelers: [] }, overrideAccess: true })
        return { ok: true }
      }
      if (a.actie === 'ritweg') {
        if (!mijn) return { ok: true }
        await payload.delete({ collection: 'match-ritten', id: mijn.id, overrideAccess: true })
        for (const s of ids(mijn.spelers)) await meld(payload, (await accountsVanSpeler(payload, s)).filter((x) => x !== mij), { titel: '🚗 Rit geannuleerd', tekst, url: '/hub' }).catch(() => 0)
        return { ok: true }
      }
      const speler = m.spelers.find((s) => s.id === a.playerId && s.team === teamId)
      if (!speler) return fout(403, 'Je kan enkel jezelf of je kind laten meerijden.')
      const rit = a.actie === 'mee' ? ritten.find((r) => Number(r.id) === a.ritId) : null
      if (a.actie === 'mee' && !rit) return fout(404, 'Deze rit bestaat niet meer.')
      if (rit && ids(rit.spelers).includes(speler.id)) return { ok: true }
      if (rit && ids(rit.spelers).length >= rit.plaatsen) return fout(409, 'Deze auto zit vol.')
      for (const r of ritten) {
        if (ids(r.spelers).includes(speler.id)) await payload.update({ collection: 'match-ritten', id: r.id, data: { spelers: ids(r.spelers).filter((x) => x !== speler.id) }, overrideAccess: true })
      }
      if (rit) {
        await payload.update({ collection: 'match-ritten', id: rit.id, data: { spelers: [...ids(rit.spelers), speler.id] }, overrideAccess: true })
        if (relId(rit.user) !== mij) await meld(payload, [relId(rit.user)], { titel: `🚗 ${speler.naam} rijdt mee`, tekst, url: '/hub' }).catch(() => 0)
      }
      return { ok: true }
    }

    if (a.actie === 'taak') {
      if (!leidt) return fout(403, 'Enkel wie de ploeg leidt zet taken klaar.')
      const wat = a.wat.replace(/\s+/g, ' ').trim().slice(0, 60)
      if (!wat || !Number.isInteger(a.aantal) || a.aantal < 1 || a.aantal > 20) return fout(400, 'Vul de taak en het aantal in.')
      await payload.create({ collection: 'match-taken', data: { match: matchId, team: teamId, wat, aantal: a.aantal, wie: [] }, overrideAccess: true })
      return { ok: true }
    }
    const taak = (await payload.find({ collection: 'match-taken', where: { and: [{ id: { equals: a.taakId } }, ...hier] }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    if (!taak) return fout(404, 'Deze taak bestaat niet meer.')
    if (a.actie === 'taakweg') {
      if (!leidt) return fout(403, 'Enkel wie de ploeg leidt schrapt taken.')
      await payload.delete({ collection: 'match-taken', id: taak.id, overrideAccess: true })
      return { ok: true }
    }
    // Een gewist account houdt geen plaats bezet.
    const anderen = ids(taak.wie).filter((x) => x !== mij)
    const bestaan = anderen.length ? (await payload.find({ collection: 'users', where: { id: { in: anderen } }, select: { name: true }, depth: 0, limit: anderen.length, overrideAccess: true })).docs.map((x) => Number(x.id)) : []
    const wie = anderen.filter((x) => bestaan.includes(x))
    if (a.actie === 'neem') {
      if (wie.length >= taak.aantal) return fout(409, 'Er is al genoeg volk.')
      wie.push(mij)
    }
    await payload.update({ collection: 'match-taken', id: taak.id, data: { wie }, overrideAccess: true })
    return { ok: true }
  })
}

/** Wie niet komt, geeft zijn plaats in de auto vrij. */
export async function plaatsVrij(payload: Payload, matchId: number, playerId: number): Promise<void> {
  await opBeurt(payload, matchId, async () => {
    const res = await payload.find({ collection: 'match-ritten', where: { match: { equals: matchId } }, depth: 0, limit: 400, overrideAccess: true })
    for (const r of res.docs) if (ids(r.spelers).includes(playerId)) await payload.update({ collection: 'match-ritten', id: r.id, data: { spelers: ids(r.spelers).filter((x) => x !== playerId) }, overrideAccess: true })
    return { ok: true }
  })
}
