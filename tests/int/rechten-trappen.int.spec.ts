// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, unknown> }))
vi.mock('@/lib/api-auth', async (origineel) => {
  const echt = await origineel<Record<string, unknown>>()
  return { ...echt, authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null }
})

import { POST as ledenRoute } from '@/app/api/club/leden/route'
import { POST as teamRoute } from '@/app/api/club/team/route'
import { POST as fedRoute } from '@/app/api/federatie/rechten/route'
import { magInClub, rechtenVan } from '@/lib/club-rechten'
import { clubsMetRechten } from '@/lib/club-rechten-beheer'
import { startMetLid, zoek } from '@/lib/berichten'
import config from '@/payload.config'

const S = Date.now()
let payload: Payload
const id: Record<string, number> = {}
/** Het account zoals het nu in de databank staat: elke aanvraag van een echte gebruiker leest het ook opnieuw. */
const vers = async (n: string) => (wie.users[n] = await payload.findByID({ collection: 'users', id: id[n]!, depth: 0, overrideAccess: true })) as { id: number; roles?: string[] | null; clubRechten?: string | null }
const doe = async (route: (r: Request) => Promise<Response>, als: string, body: unknown) => {
  if (id[als]) await vers(als)
  const r = await route(new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: als }, body: JSON.stringify(body) }))
  return { status: r.status, ...((await r.json()) as { error?: string; ok?: boolean; wacht?: boolean; link?: string; gemaild?: boolean; id?: number }) }
}

describe('rechten in trappen: federatie → club → lid', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const k of ['A', 'B']) {
      id[`club${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `Trap${k} ${S}` }, overrideAccess: true })).id)
      id[`ploeg${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `Trap${k} ${S}`, club: id[`club${k}`], category: 'senioren', reeks: 'LH' }, overrideAccess: true })).id)
    }
    const user = async (n: string, data: Record<string, unknown>) => {
      id[n] = Number((await payload.create({ collection: 'users', data: { email: `${n}-${S}@trap.be`, password: 'geheim123', name: n, ...data } as never, overrideAccess: true })).id)
      await vers(n)
    }
    await user('fed', { roles: ['federatie'] })
    await user('baas', { roles: ['club-beheerder'], club: id.clubA })
    await user('lid', { roles: ['club-lid'], club: id.clubA })
    await user('elders', { roles: ['club-lid'], club: id.clubB })
    await user('nieuw', { roles: ['viewer'], club: id.clubB })
  }, 90_000)

  it('de club geeft een lid rechten: het wordt medewerker, enkel voor wat het kreeg', async () => {
    expect(await doe(teamRoute, 'baas', { userId: id.lid, rechten: ['leden', 'geld'] })).toMatchObject({ status: 200 })
    const lid = await vers('lid')
    expect(lid.roles).toContain('club-medewerker')
    expect(rechtenVan(lid)).toEqual(['leden', 'geld'])
    // Een medewerker deelt zelf niets uit, en niemand geeft rechten aan een lid van een andere club.
    expect((await doe(teamRoute, 'lid', { userId: id.lid, rechten: ['nieuws'] })).status).toBe(403)
    expect((await doe(teamRoute, 'baas', { userId: id.elders, rechten: ['leden'] })).status).toBe(403)
    expect((await doe(teamRoute, 'baas', { userId: id.lid, rechten: ['admin'] })).status).toBe(400)
  })

  it('de federatie zet een recht uit: de beheerder én zijn lid zijn het meteen kwijt, en kunnen het niet uitdelen', async () => {
    expect((await doe(fedRoute, 'baas', { actie: 'recht', club: id.clubA, recht: 'geld', aan: false })).status).toBe(403)
    expect(await doe(fedRoute, 'fed', { actie: 'recht', club: id.clubA, recht: 'geld', aan: false })).toMatchObject({ status: 200 })
    expect(magInClub(await vers('baas'), 'geld')).toBe(false)
    expect(rechtenVan(await vers('lid'))).toEqual(['leden'])
    expect((await doe(teamRoute, 'baas', { userId: id.lid, rechten: ['geld'] })).status).toBe(403)
    // De andere club merkt niets.
    const [a, b] = ['clubA', 'clubB'].map((k) => k)
    const lijst = await clubsMetRechten(payload)
    expect(lijst.find((c) => c.id === id[a!])).toMatchObject({ uit: ['geld'], ploegen: 1, beheerders: [{ naam: 'baas' }], leden: [{ naam: 'lid', rechten: ['leden'] }] })
    expect(lijst.find((c) => c.id === id[b!])?.uit).toEqual([])
    // Weer aan: het lid heeft zijn recht terug.
    await doe(fedRoute, 'fed', { actie: 'recht', club: id.clubA, recht: 'geld', aan: true })
    expect(rechtenVan(await vers('lid'))).toEqual(['leden', 'geld'])
  })

  it('wie "leden" niet kreeg, komt ook niet aan de leden', async () => {
    await doe(teamRoute, 'baas', { userId: id.lid, rechten: ['geld'] })
    const body = { actie: 'opslaan', voornaam: 'Piet', achternaam: `Trap${S}`, birthDate: '1990-01-01', geslacht: 'm', soortLid: 'lid', email: `piet-${S}@trap.be` }
    expect((await doe(ledenRoute, 'lid', body)).status).toBe(403)
    const r = await doe(ledenRoute, 'baas', body)
    expect(r.status).toBe(200)
    id.piet = r.id!
    // Via de gewone Payload-API kan het evenmin.
    const via = await payload.find({ collection: 'players', where: { id: { equals: id.piet } }, user: (await vers('lid')) as never, overrideAccess: false })
    expect((via.docs[0] as { email?: string } | undefined)?.email ?? null).toBeNull()
  })

  it('geen enkel recht meer: gewoon lid', async () => {
    await doe(teamRoute, 'baas', { userId: id.lid, rechten: [] })
    const lid = await vers('lid')
    expect(lid.roles).not.toContain('club-medewerker')
    expect(lid.roles).toContain('club-lid')
    expect(rechtenVan(lid)).toEqual([])
  })

  it('een lid zonder login: het recht staat klaar en gaat in zodra het een login krijgt', async () => {
    expect(await doe(teamRoute, 'baas', { lidId: id.piet, rechten: ['nieuws'] })).toMatchObject({ status: 200, wacht: true })
    expect((await payload.findByID({ collection: 'players', id: id.piet, depth: 0, overrideAccess: true })).wachtRechten).toBe('nieuws')
    expect((await doe(ledenRoute, 'elders', { actie: 'login', playerId: id.piet })).status).toBe(403)
    const r = await doe(ledenRoute, 'baas', { actie: 'login', playerId: id.piet })
    expect(r).toMatchObject({ status: 200, gemaild: false })
    expect(r.link).toMatch(/token=/)
    const account = (await payload.find({ collection: 'users', where: { player: { equals: id.piet } }, depth: 0, overrideAccess: true })).docs[0]!
    expect(rechtenVan(account)).toEqual(['nieuws'])
    expect((await payload.findByID({ collection: 'players', id: id.piet, depth: 0, overrideAccess: true })).wachtRechten).toBeFalsy()
    // Een tweede keer geeft geen nieuwe link: het account bestaat al.
    expect((await doe(ledenRoute, 'baas', { actie: 'login', playerId: id.piet })).link).toBeUndefined()
    // En je kan hem vanaf zijn fiche schrijven; hij staat ook zonder zoeken in de lijst.
    expect(await startMetLid(payload, wie.users.baas as never, id.piet)).toMatchObject({ ok: true, sleutel: `direct:${[id.baas, Number(account.id)].sort((a, b) => a - b).join('-')}` })
    const bekend = (await zoek(payload, wie.users.baas as never, '', true)).mensen
    expect(bekend.find((p) => p.id === Number(account.id))).toMatchObject({ bij: 'club' })
    expect(bekend.map((p) => p.id)).not.toContain(id.elders)
  })

  it('de federatie kiest de beheerder: enkel iemand van die club', async () => {
    expect((await doe(fedRoute, 'fed', { actie: 'beheerder', club: id.clubA, user: id.nieuw, aan: true })).status).toBe(404)
    expect((await doe(fedRoute, 'fed', { actie: 'beheerder', club: id.clubB, user: id.nieuw, aan: true })).status).toBe(200)
    expect((await vers('nieuw')).roles).toEqual(expect.arrayContaining(['club-beheerder']))
    expect(rechtenVan(await vers('nieuw'))).toHaveLength(6)
    expect((await doe(fedRoute, 'fed', { actie: 'beheerder', club: id.clubB, user: id.nieuw, aan: false })).status).toBe(200)
    const na = await vers('nieuw')
    expect(na.roles).not.toContain('club-beheerder')
    expect(na.roles?.length).toBeGreaterThan(0)
    expect(rechtenVan(na)).toEqual([])
  })

  it('alle clubs samen', async () => {
    await doe(fedRoute, 'fed', { actie: 'recht', club: 'alle', recht: 'schermen', aan: false })
    expect((await clubsMetRechten(payload)).every((c) => c.uit.includes('schermen'))).toBe(true)
    await doe(fedRoute, 'fed', { actie: 'recht', club: 'alle', recht: 'schermen', aan: true })
    expect((await clubsMetRechten(payload)).every((c) => c.uit.length === 0)).toBe(true)
  })
})
