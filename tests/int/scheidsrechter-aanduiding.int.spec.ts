// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, unknown> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { POST as rondvraagRoute } from '@/app/api/federatie/sr-rondvraag/route'
import { POST as toewijzingenRoute } from '@/app/api/federatie/toewijzingen/route'
import { POST as beschikbaarRoute } from '@/app/api/scheidsrechter/beschikbaarheid/route'
import { POST as wedstrijdRoute } from '@/app/api/scheidsrechter/wedstrijd/[matchId]/route'
import { dateStrBE, shiftDateStr, zaterdagVan } from '@/lib/datetime'
import { akkoordHerinneringen, isAkkoord, portaal, srDoen } from '@/lib/sr-aanduiding'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const ZA = shiftDateStr(zaterdagVan(dateStrBE()), 28)
const id: Record<string, number> = {}
const user: Record<string, number> = {}

const req = (als: string | null, body: unknown) =>
  new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(als ? { authorization: als } : {}) }, body: JSON.stringify(body) })
const doe = async (als: string | null, match: number, body: object) => {
  const r = await wedstrijdRoute(req(als, body), { params: Promise.resolve({ matchId: String(match) }) })
  return { status: r.status, ...((await r.json()) as { error?: string }) }
}
const verdeel = (l: [number, number | null][]) => toewijzingenRoute(req('verdeler', { toewijzingen: l.map(([matchId, officialId]) => ({ matchId, officialId })) }))
const blad = async (match: number) => (await payload.find({ collection: 'matchsheets', where: { match: { equals: match } }, depth: 0, overrideAccess: true })).docs[0]
const datum = async (match: number) => String((await payload.findByID({ collection: 'matches', id: match, depth: 0, overrideAccess: true })).date)
const akkoord = async (match: number) => isAkkoord((await blad(match)) as never, await datum(match))
const meldingen = async (wieDan: string, stuk: string) =>
  (await payload.find({ collection: 'meldingen', where: { user: { equals: user[wieDan] } }, depth: 0, limit: 200, overrideAccess: true })).docs.filter((m) => `${m.titel} ${m.tekst}`.includes(stuk))
let ploegen: number[] = []
const wedstrijd = async (dag: string, uur: string) =>
  Number((await payload.create({ collection: 'matches', data: { homeTeam: ploegen[0], awayTeam: ploegen[1], reeks: 'U12A', date: `${dag}T${uur}:00.000Z`, status: 'scheduled' } as never, overrideAccess: true })).id)

describe('een aanduiding van begin tot eind', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // De eerste gebruiker van een lege databank wordt admin; die speelt hier niet mee.
    for (const n of ['beheer', 'an', 'bert', 'cis', 'verdeler', 'lid']) {
      const sr = ['an', 'bert', 'cis'].includes(n)
      user[n] = Number((await payload.create({ collection: 'users', data: { email: `${n}-${S}@sr.be`, password: 'geheim123', name: n, roles: [sr ? 'scheidsrechter' : n === 'beheer' ? 'admin' : 'viewer'] as never }, overrideAccess: true })).id)
      if (sr) id[n] = Number((await payload.create({ collection: 'officials', data: { name: `${n} ${S}`, type: 'scheidsrechter', user: user[n] }, overrideAccess: true })).id)
      wie.users[n] = { id: user[n], roles: sr ? ['scheidsrechter'] : ['viewer'], official: id[n] }
    }
    await payload.create({ collection: 'function-grants', data: { user: user.verdeler, functie: 'beheer/scheidsrechters' }, overrideAccess: true })
    const club = await payload.create({ collection: 'clubs', data: { name: `Aanduiding ${S}` }, overrideAccess: true })
    ploegen = []
    for (const n of ['T', 'U']) ploegen.push(Number((await payload.create({ collection: 'teams', data: { name: `${n} ${S}`, club: club.id, category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id))
    id.m1 = await wedstrijd(ZA, '08:00')
    id.m2 = await wedstrijd(ZA, '12:00')
    id.m3 = await wedstrijd(ZA, '08:10')
  }, 90_000)

  it('één bericht voor alles samen, en dan bevestigen', async () => {
    expect((await verdeel([[id.m1, id.an], [id.m2, id.an]])).status).toBe(200)
    expect(await meldingen('an', 'Je fluit 2 wedstrijden')).toHaveLength(1)
    expect(await akkoord(id.m1)).toBe(false)
    expect((await doe(null, id.m1, { action: 'akkoord' })).status).toBe(401)
    expect((await doe('lid', id.m1, { action: 'akkoord' })).status).toBe(403)
    expect((await doe('bert', id.m1, { action: 'akkoord' })).status).toBe(403)
    expect((await doe('an', id.m1, { action: 'akkoord' })).status).toBe(200)
    expect(await akkoord(id.m1)).toBe(true)
    // Nog eens hetzelfde bewaren wist het akkoord niet.
    await verdeel([[id.m1, id.an]])
    expect(await akkoord(id.m1)).toBe(true)
  })

  it('op een andere dag vraagt het opnieuw een akkoord', async () => {
    const m = await wedstrijd(shiftDateStr(ZA, 7), '08:00')
    await verdeel([[m, id.an]])
    await doe('an', m, { action: 'akkoord' })
    expect(await akkoord(m)).toBe(true)
    await payload.update({ collection: 'matches', id: m, data: { date: `${shiftDateStr(ZA, 8)}T08:00:00.000Z` }, overrideAccess: true })
    expect(await akkoord(m)).toBe(false)
  })

  it('kan niet: ze komt vrij, de dag klopt en de verantwoordelijke weet het', async () => {
    expect((await doe('an', id.m2, { action: 'release' })).status).toBe(200)
    expect((await blad(id.m2)).assignedReferee ?? null).toBeNull()
    expect(await meldingen('verdeler', 'kan niet fluiten')).toHaveLength(1)
    const rij = (await payload.find({ collection: 'sr-beschikbaarheid', where: { and: [{ official: { equals: id.an } }, { dag: { equals: ZA } }] }, depth: 0, overrideAccess: true })).docs[0]
    expect(rij.namiddag).toBe('nee')
    expect((await doe('an', id.m2, { action: 'akkoord' })).status).toBe(403)
  })

  it('doorgeven enkel aan wie kan; de nieuwe bevestigt zelf', async () => {
    await beschikbaarRoute(req('bert', { dagen: [{ dag: ZA, voormiddag: 'nee' }] }))
    expect((await doe('an', id.m1, { action: 'handoff', targetOfficialId: id.bert })).status).toBe(409)
    expect(Number((await blad(id.m1)).assignedReferee)).toBe(id.an)
    expect((await doe('an', id.m1, { action: 'handoff', targetOfficialId: id.cis })).status).toBe(200)
    expect(Number((await blad(id.m1)).assignedReferee)).toBe(id.cis)
    expect(await akkoord(id.m1)).toBe(false)
    expect(await meldingen('cis', 'Fluit jij deze wedstrijd?')).toHaveLength(1)
    expect(await meldingen('verdeler', 'geeft door aan')).toHaveLength(1)
  })

  it('nemen: niet als het overlapt, en van twee tegelijk krijgt er één ze', async () => {
    // Cis fluit al om 9 u; tien minuten later op hetzelfde uur gaat niet.
    expect((await doe('cis', id.m3, { action: 'claim' })).status).toBe(409)
    const r = await Promise.all([doe('bert', id.m2, { action: 'claim' }), doe('cis', id.m2, { action: 'claim' })])
    expect(r.map((x) => x.status).sort()).toEqual([200, 409])
    expect(await akkoord(id.m2)).toBe(true)
    expect(await meldingen('verdeler', 'neemt een wedstrijd')).toHaveLength(1)
  })

  it('rondvraag: enkel aan wie kan, en geen twee keer', async () => {
    expect((await rondvraagRoute(req('an', { matchId: id.m3 }))).status).toBe(403)
    await rondvraagRoute(req('verdeler', { matchId: id.m3 }))
    await rondvraagRoute(req('verdeler', { matchId: id.m3 }))
    expect(await meldingen('an', 'Kan jij fluiten?')).toHaveLength(1)
    expect(await meldingen('bert', 'Kan jij fluiten?')).toHaveLength(0)
    expect(await meldingen('cis', 'Kan jij fluiten?')).toHaveLength(0)
    expect((await rondvraagRoute(req('verdeler', { matchId: id.m1 }))).status).toBe(409)
  })

  it('het portaal: mijn wedstrijden met wie ze kan overnemen, en waarom een vrije niet past', async () => {
    const cis = await portaal(payload, id.cis)
    const m1 = cis.mijn.find((w) => w.id === id.m1)!
    expect(m1).toMatchObject({ akkoord: false, kanNog: true })
    expect(m1.naar.map((n) => n.id)).toContain(id.an)
    expect(m1.naar.map((n) => n.id)).not.toContain(id.bert)
    expect(cis.vrij.find((w) => w.id === id.m3)!.redenen.length).toBeGreaterThan(0)
    expect((await portaal(payload, id.an)).vrij.find((w) => w.id === id.m3)!.redenen).toEqual([])
  })

  it('herinnert één keer wie nog niet bevestigde, en een begonnen wedstrijd ligt vast', async () => {
    const nu = new Date(new Date(await datum(id.m1)).getTime() - 2 * 86_400_000)
    await akkoordHerinneringen(payload, nu)
    await akkoordHerinneringen(payload, nu)
    expect(await meldingen('cis', 'Fluit je deze wedstrijd?')).toHaveLength(1)
    const na = new Date(await datum(id.m1)).getTime() + 60_000
    for (const actie of ['akkoord', 'kanniet'] as const) expect(await srDoen(payload, wie.users.cis as { id: number }, id.m1, { actie }, na)).toMatchObject({ ok: false, status: 409 })
    await payload.update({ collection: 'matches', id: id.m1, data: { status: 'live' }, overrideAccess: true })
    expect((await doe('cis', id.m1, { action: 'release' })).status).toBe(409)
  })
})
