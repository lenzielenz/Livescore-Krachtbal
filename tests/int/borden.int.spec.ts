// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { GET, POST } from '@/app/api/borden/route'
import { POST as dashboardRoute } from '@/app/api/dashboard/route'
import { persoonlijkeBijzakenWissen } from '@/lib/account-opruimen'
import type { Bord } from '@/lib/bord'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const req = (als: string | null, body: unknown) =>
  new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(als ? { authorization: als } : {}) }, body: JSON.stringify(body) })
const doe = async (als: string | null, body: unknown) => {
  const r = await POST(req(als, body))
  return { status: r.status, ...((await r.json()) as { bord?: Bord | null; error?: string }) }
}
const zie = async (als: string, id: number) => (await GET(new Request(`http://localhost/api/borden?id=${id}`, { headers: { authorization: als } }))).status
const kaarten = (b: Bord) => b.kaarten.map((k) => `${k.titel}:${k.kolom}`)

describe('kanbanborden en eigen dashboard', () => {
  let clubA = 0
  let bord: Bord
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    clubA = await club('A')
    const clubB = await club('B')
    for (const [n, rol, c] of [['admin', 'admin', null], ['baas', 'club-beheerder', clubA], ['hulp', 'club-medewerker', clubA], ['ander', 'club-beheerder', clubB], ['lid', 'viewer', clubA]] as const) {
      const u = await payload.create({ collection: 'users', data: { email: `${n}-${S}@bord.be`, password: 'geheim123', name: n, roles: [rol] as never, club: c }, overrideAccess: true })
      wie.users[n] = { id: Number(u.id), roles: [rol], club: c } as never
    }
  }, 90_000)

  it('een clubbord is van de staf van die club, een eigen bord van jou alleen', async () => {
    expect((await doe(null, { actie: 'maak', naam: 'x', soort: 'eigen' })).status).toBe(401)
    expect((await doe('lid', { actie: 'maak', naam: 'x', soort: 'club' })).status).toBe(403)
    expect((await doe('baas', { actie: 'maak', naam: 'x', soort: 'federatie' })).status).toBe(403)
    bord = (await doe('baas', { actie: 'maak', naam: 'Eetfestijn', soort: 'club' })).bord!
    expect(bord.kolommen.map((k) => k.naam)).toEqual(['Te doen', 'Bezig', 'Klaar'])
    expect(bord.mensen.map((m) => m.naam)).toEqual(['baas', 'hulp'])
    expect(await zie('hulp', bord.id)).toBe(200)
    for (const n of ['ander', 'lid']) {
      expect(await zie(n, bord.id)).toBe(404)
      expect((await doe(n, { bord: bord.id, actie: 'erbij', kolom: 'doen', titel: 'x' })).status).toBe(404)
    }
    const eigen = (await doe('lid', { actie: 'maak', naam: 'Van mij', soort: 'eigen' })).bord!
    expect(await zie('admin', eigen.id)).toBe(404)
  })

  it('kaarten erbij, ook tegelijk, en verzetten', async () => {
    await Promise.all(['a', 'b', 'c'].map((titel) => doe('baas', { bord: bord.id, actie: 'erbij', kolom: 'doen', titel })))
    const b = (await doe('hulp', { bord: bord.id, actie: 'erbij', kolom: 'bezig', titel: 'd' })).bord!
    expect(b.kaarten).toHaveLength(4)
    const id = (t: string) => b.kaarten.find((k) => k.titel === t)!.id
    const eerste = b.kaarten[0]
    const na = (await doe('baas', { bord: bord.id, actie: 'zet', kaart: id('d'), kolom: 'doen', voor: eerste.id })).bord!
    expect(kaarten(na)[0]).toBe('d:doen')
    expect((await doe('baas', { bord: bord.id, actie: 'zet', kaart: id('d'), kolom: 'bestaatniet' })).status).toBe(400)
    // Een kaart van een ander bord raakt niets.
    const ander = (await doe('ander', { actie: 'maak', naam: 'B', soort: 'club' })).bord!
    expect((await doe('ander', { bord: ander.id, actie: 'kaartweg', kaart: id('a') })).status).toBe(200)
    expect((await doe('baas', { bord: bord.id, actie: 'zet', kaart: id('a'), kolom: 'klaar' })).bord!.kaarten).toHaveLength(4)
  })

  it('wie een taak krijgt, hoort het; enkel mensen van het bord', async () => {
    const k = (await doe('baas', { bord: bord.id, actie: 'erbij', kolom: 'doen', titel: 'Tafels zetten' })).bord!.kaarten.find((x) => x.titel === 'Tafels zetten')!
    const v = { bord: bord.id, actie: 'wijzig', kaart: k.id, titel: 'Tafels zetten', tegen: '2027-02-01', kleur: 'geel' }
    expect((await doe('baas', { ...v, wie: wie.users.ander.id })).status).toBe(400)
    expect((await doe('baas', { ...v, tegen: '32/1' })).status).toBe(400)
    const na = (await doe('baas', { ...v, wie: wie.users.hulp.id })).bord!.kaarten.find((x) => x.id === k.id)!
    expect(na).toMatchObject({ wie: wie.users.hulp.id, tegen: '2027-02-01', kleur: 'geel' })
    await doe('baas', { ...v, wie: wie.users.hulp.id })
    const m = await payload.find({ collection: 'meldingen', where: { user: { equals: wie.users.hulp.id } }, overrideAccess: true })
    expect(m.docs.filter((x) => x.titel.includes('Tafels'))).toHaveLength(1)
  })

  it('een kolom met kaarten gaat niet weg, en verwijderen mag de maker of de beheerder', async () => {
    expect((await doe('baas', { bord: bord.id, actie: 'instellen', naam: 'Eetfestijn', kolommen: [{ id: 'klaar', naam: 'Klaar' }] })).status).toBe(409)
    const nieuw = [...bord.kolommen, { id: 'later', naam: 'Later' }]
    expect((await doe('hulp', { bord: bord.id, actie: 'instellen', naam: 'Feest', kolommen: nieuw })).bord!.kolommen).toHaveLength(4)
    expect((await doe('hulp', { bord: bord.id, actie: 'weg' })).status).toBe(403)
    expect((await doe('baas', { bord: bord.id, actie: 'weg' })).bord).toBeNull()
    expect((await payload.count({ collection: 'bord-kaarten', where: { bord: { equals: bord.id } }, overrideAccess: true })).totalDocs).toBe(0)
  })

  it('bewaart de eigen indeling, enkel met wat mag', async () => {
    expect((await dashboardRoute(req('lid', { tegels: 'x' }))).status).toBe(400)
    expect((await dashboardRoute(req('lid', { tegels: [{ k: 'nieuws', g: 'm' }, { k: 'doen-federatie', g: 'm' }] }))).status).toBe(200)
    const lees = async () => (await payload.findByID({ collection: 'users', id: wie.users.lid.id, depth: 0, overrideAccess: true })).dashboard as { tegels: unknown[] } | null
    expect((await lees())!.tegels).toEqual([{ k: 'nieuws', g: 'm' }])
    await dashboardRoute(req('lid', { tegels: null }))
    expect(await lees()).toBeNull()
  })

  it('een account of club weg: ook de borden', async () => {
    await payload.delete({ collection: 'users', id: wie.users.lid.id, overrideAccess: true })
    await doe('hulp', { actie: 'maak', naam: 'Blijft', soort: 'club' })
    await persoonlijkeBijzakenWissen(payload, wie.users.hulp.id)
    await payload.delete({ collection: 'users', id: wie.users.hulp.id, overrideAccess: true })
    expect((await payload.find({ collection: 'borden', where: { naam: { equals: 'Van mij' } }, overrideAccess: true })).totalDocs).toBe(0)
    const van = () => payload.count({ collection: 'borden', where: { club: { equals: clubA } }, overrideAccess: true })
    expect((await van()).totalDocs).toBe(1)
    await payload.delete({ collection: 'clubs', id: clubA, overrideAccess: true })
    expect((await van()).totalDocs).toBe(0)
  })
})
