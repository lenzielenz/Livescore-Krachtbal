// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

process.env.PLATFORM_OMGEVING = 'federatie-test'

import config from '@/payload.config'
import { POST as route } from '@/app/api/clubwissel/route'
import { GET as briefRoute } from '@/app/api/clubwissel/brief/route'
import { POST as intakeRoute } from '@/app/api/club/intake/route'
import { POST as bordRoute } from '@/app/api/federatie/aanvragen/route'
import { wisselAanvragen, wisselBehandelen, wisselRonde } from '@/lib/clubwissel-server'

// Van club veranderen, met echte logins: de balie botst op een bestaand lid → wissel → vorige club → federatie
// (via het bord) → de speler verhuist met zijn dossier. En de opzegging in juni, zonder akkoord van de club.

let payload: Payload
const S = Date.now()
const PW = 'clubwissel-123'
const tok: Record<string, string> = {}
const wie: Record<string, { id: number; roles: string[]; club?: number }> = {}
const ids = { A: 0, B: 0, tA: 0, tB: 0, speler: 0, trainer: 0 }
const persoon = { voornaam: 'Wissel', achternaam: `Speler${S}`, geboren: '2001-05-06' }

async function login(n: string, data: Record<string, unknown>) {
  const u = await payload.create({ collection: 'users', data: { email: `cw-${n}-${S}@test.be`, password: PW, ...data } as never, overrideAccess: true })
  wie[n] = { id: Number(u.id), roles: (data.roles as string[]) ?? [], club: data.club as number }
  tok[n] = String((await payload.login({ collection: 'users', data: { email: `cw-${n}-${S}@test.be`, password: PW } })).token)
}
const post = async (r: (q: Request) => Promise<Response>, body: Record<string, unknown>, n: string) => {
  const res = await r(new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `JWT ${tok[n]}` }, body: JSON.stringify(body) }))
  return { status: res.status, j: (await res.json()) as { id?: number; error?: string; code?: string; lid?: { id: number; club: string; eigen: boolean; lopend: boolean } | null } }
}
const speler = () => payload.findByID({ collection: 'players', id: ids.speler, depth: 0, overrideAccess: true })
const wissel = async (id: number) => (await payload.findByID({ collection: 'clubwissels', id, depth: 0, overrideAccess: true })).status

describe('clubwissel', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'users', data: { email: `cw-eerste-${S}@test.be`, password: PW }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `CW ${n} ${S}` } as never, overrideAccess: true })).id)
    const ploeg = async (c: number) => Number((await payload.create({ collection: 'teams', data: { name: `CW ploeg ${c} ${S}`, club: c, reeks: 'LH', category: 'senioren' } as never, overrideAccess: true })).id)
    ids.A = await club('A')
    ids.B = await club('B')
    ids.tA = await ploeg(ids.A)
    ids.tB = await ploeg(ids.B)
    ids.speler = Number((await payload.create({ collection: 'players', data: { team: ids.tA, shirtNumber: 7, name: `${persoon.voornaam} ${persoon.achternaam}`, voornaam: persoon.voornaam, achternaam: persoon.achternaam, birthDate: persoon.geboren, vergunningsstatus: 'geldig', registratieStatus: 'goedgekeurd' } as never, overrideAccess: true })).id)
    await payload.create({ collection: 'players', data: { team: ids.tB, shirtNumber: 7, name: 'Al Zeven' } as never, overrideAccess: true })
    await payload.create({ collection: 'sanctions', data: { player: ids.speler, aantal: 2, reden: 'test' } as never, overrideAccess: true })
    await login('fed', { roles: ['federatie'] })
    await login('a', { roles: ['club-beheerder'], club: ids.A })
    await login('b', { roles: ['club-beheerder'], club: ids.B })
    await login('lid', { club: ids.A, player: ids.speler })
  }, 120_000)

  it('maakt aan de balie geen tweede dossier van iemand die al lid is', async () => {
    const r = await post(intakeRoute, { voornaam: persoon.voornaam, achternaam: persoon.achternaam, birthDate: persoon.geboren, geslacht: 'm', teamId: ids.tB, email: 'x@test.be' }, 'b')
    expect(r).toMatchObject({ status: 409, j: { code: 'clubwissel' } })
    expect(r.j.error).toContain(`CW A ${S}`)
  })

  it('zoekt enkel op volledige naam en geboortedatum, en niet voor een gewoon lid', async () => {
    expect((await post(route, { actie: 'zoeken', ...persoon }, 'b')).j.lid).toMatchObject({ id: ids.speler, eigen: false, lopend: false })
    expect((await post(route, { actie: 'zoeken', ...persoon, geboren: '2001-05-07' }, 'b')).j.lid).toBeNull()
    expect((await post(route, { actie: 'zoeken', ...persoon, voornaam: '' }, 'b')).j.lid).toBeNull()
    expect((await post(route, { actie: 'zoeken', ...persoon }, 'lid')).status).toBe(403)
  })

  it('vraagt vrijgave aan de vorige club; weigeren vraagt een reden', async () => {
    const basis = { actie: 'aanvragen', ...persoon, naarPloeg: ids.tB, soort: 'vrij' }
    expect((await post(route, { ...basis, akkoord: false }, 'b')).status).toBe(400)
    expect((await post(route, { ...basis, akkoord: true }, 'a')).status).toBe(403)
    const r = await post(route, { ...basis, akkoord: true }, 'b')
    expect(r.status).toBe(200)
    expect((await post(route, { ...basis, akkoord: true }, 'b')).status).toBe(409)
    // De nieuwe club beslist niet zelf, en de federatie nog niet.
    expect((await post(route, { actie: 'vrijgeven', id: r.j.id }, 'b')).status).toBe(403)
    expect((await post(bordRoute, { sleutel: `clubwissel:${r.j.id}`, actie: 'goedkeuren' }, 'fed')).status).toBe(409)
    expect((await post(route, { actie: 'weigeren', id: r.j.id, toelichting: '' }, 'a')).status).toBe(400)
    expect((await post(route, { actie: 'weigeren', id: r.j.id, toelichting: 'Materiaal niet terug' }, 'a')).status).toBe(200)
    expect(await wissel(r.j.id!)).toBe('geweigerd')
    expect((await speler()).club).toBe(ids.A)
  })

  it('laat het lid zelf een wissel stoppen die niet klopt', async () => {
    const r = await post(route, { actie: 'aanvragen', ...persoon, naarPloeg: ids.tB, soort: 'vrij', akkoord: true }, 'b')
    expect((await post(route, { actie: 'intrekken', id: r.j.id }, 'lid')).status).toBe(200)
    expect(await wissel(r.j.id!)).toBe('ingetrokken')
  })

  it('verhuist de speler na vrijgave en goedkeuring op het bord, met knipjes en account', async () => {
    const r = await post(route, { actie: 'aanvragen', ...persoon, naarPloeg: ids.tB, soort: 'vrij', akkoord: true }, 'b')
    expect((await post(route, { actie: 'vrijgeven', id: r.j.id }, 'a')).status).toBe(200)
    expect((await post(bordRoute, { sleutel: `clubwissel:${r.j.id}`, actie: 'goedkeuren' }, 'fed')).j.error).toBeUndefined()
    expect(await wissel(r.j.id!)).toBe('uitgevoerd')
    expect(await speler()).toMatchObject({ club: ids.B, team: ids.tB, shirtNumber: 1, vergunningsstatus: 'geldig' })
    expect((await payload.count({ collection: 'sanctions', where: { player: { equals: ids.speler } }, overrideAccess: true })).totalDocs).toBe(1)
    expect((await payload.findByID({ collection: 'users', id: wie.lid!.id, depth: 0, overrideAccess: true })).club).toBe(ids.B)
    const lm = await payload.find({ collection: 'lidmaatschappen', where: { player: { equals: ids.speler } }, depth: 0, overrideAccess: true })
    expect(lm.docs.some((d) => d.club === ids.B && !d.tot)).toBe(true)
  })

  it('juni: geen akkoord van de club nodig, en het gaat in op 1 juli', async () => {
    const u = (n: string) => ({ ...wie[n], collection: 'users' }) as never
    const nu = new Date('2027-06-20T10:00:00Z')
    const vraag = { ...persoon, naarPloeg: ids.tA, soort: 'juni', akkoord: true }
    expect(await wisselAanvragen(payload, u('a'), { ...vraag, brief: '2027-05-30' }, nu)).toMatchObject({ ok: false })
    const r = await wisselAanvragen(payload, u('a'), { ...vraag, brief: '2027-06-18' }, nu)
    if (!r.ok) throw new Error(r.error)
    expect(await wissel(r.id)).toBe('wacht_federatie')
    expect(await wisselBehandelen(payload, u('fed'), r.id, 'goedkeuren', '', nu)).toEqual({ ok: true })
    expect(await wissel(r.id)).toBe('goedgekeurd')
    expect(await wisselRonde(payload, new Date('2027-06-30T06:00:00Z'))).toBe(0)
    expect((await speler()).club).toBe(ids.B)
    expect(await wisselRonde(payload, new Date('2027-07-01T06:00:00Z'))).toBe(1)
    expect((await speler()).club).toBe(ids.A)
  })

  it('maakt de brief enkel voor jezelf', async () => {
    const haal = (q: string, n: string) => briefRoute(new Request(`http://localhost/api/clubwissel/brief${q}`, { headers: { Authorization: `JWT ${tok[n]}` } }))
    const r = await haal(`?speler=${ids.speler}`, 'lid')
    expect([r.status, r.headers.get('content-type')]).toEqual([200, 'application/pdf'])
    expect((await haal(`?speler=${ids.speler}`, 'b')).status).toBe(403)
    expect((await haal('', 'b')).status).toBe(200)
  })
})
