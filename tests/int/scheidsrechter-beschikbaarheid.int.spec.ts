// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, unknown> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { POST as profielRoute } from '@/app/api/federatie/sr-profiel/route'
import { POST as herinneringRoute } from '@/app/api/federatie/sr-herinnering/route'
import { POST as toewijzingenRoute } from '@/app/api/federatie/toewijzingen/route'
import { POST as beschikbaarRoute } from '@/app/api/scheidsrechter/beschikbaarheid/route'
import { POST as eigenProfielRoute } from '@/app/api/scheidsrechter/profiel/route'
import { laadProfielen } from '@/lib/sr-beschikbaarheid-server'
import { dateStrBE, shiftDateStr, zaterdagVan } from '@/lib/datetime'
import config from '@/payload.config'

let payload: Payload
const STAMP = Date.now()
const ZA = shiftDateStr(zaterdagVan(dateStrBE()), 21)
let an = 0
let bert = 0
let verdeler = 0
let matchId = 0

const req = (als: string | null, body: unknown) =>
  new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(als ? { authorization: als } : {}) }, body: JSON.stringify(body) })
const rijen = (official: number) => payload.find({ collection: 'sr-beschikbaarheid', where: { official: { equals: official } }, depth: 0, overrideAccess: true }).then((r) => r.docs)

describe('beschikbaarheid van scheidsrechters', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const user = (n: string, roles: string[]) =>
      payload.create({ collection: 'users', data: { email: `${n}-${STAMP}@test.be`, password: 'geheim123', name: n, roles: roles as never }, overrideAccess: true })
    const [uAn, uVerdeler, uLid] = [await user('an', ['scheidsrechter']), await user('verdeler', ['viewer']), await user('lid', ['viewer'])]
    verdeler = Number(uVerdeler.id)
    an = Number((await payload.create({ collection: 'officials', data: { name: `An ${STAMP}`, type: 'scheidsrechter', user: uAn.id }, overrideAccess: true })).id)
    bert = Number((await payload.create({ collection: 'officials', data: { name: `Bert ${STAMP}`, type: 'scheidsrechter' }, overrideAccess: true })).id)
    await payload.create({ collection: 'function-grants', data: { user: uVerdeler.id, functie: 'beheer/scheidsrechters' }, overrideAccess: true })
    wie.users = {
      an: { id: uAn.id, roles: ['scheidsrechter'], official: an },
      verdeler: { id: uVerdeler.id, roles: ['viewer'] },
      lid: { id: uLid.id, roles: ['viewer'] },
    }
    const club = await payload.create({ collection: 'clubs', data: { name: `SR ${STAMP}` }, overrideAccess: true })
    const ploeg = (n: string) => payload.create({ collection: 'teams', data: { name: `${n} ${STAMP}`, club: club.id, category: 'U12', reeks: 'U12A' }, overrideAccess: true })
    const m = await payload.create({
      collection: 'matches',
      data: { homeTeam: (await ploeg('T')).id, awayTeam: (await ploeg('U')).id, reeks: 'U12A', date: `${ZA}T09:00:00.000Z`, status: 'scheduled' } as never,
      overrideAccess: true,
    })
    matchId = Number(m.id)
  }, 90_000)

  it('enkel de scheidsrechter zelf of de verantwoordelijke', async () => {
    const dagen = [{ dag: ZA, voormiddag: 'ja' }]
    expect((await beschikbaarRoute(req(null, { dagen }))).status).toBe(401)
    expect((await beschikbaarRoute(req('lid', { dagen, officialId: an }))).status).toBe(403)
    expect((await beschikbaarRoute(req('an', { dagen, officialId: bert }))).status).toBe(403)
    expect((await profielRoute(req('an', { officialId: an, profiel: {} }))).status).toBe(403)
    expect((await herinneringRoute(req('lid', { zaterdag: ZA, officialIds: [an] }))).status).toBe(403)
    expect((await toewijzingenRoute(req('lid', { toewijzingen: [{ matchId, officialId: an }] }))).status).toBe(403)
    expect(await rijen(an)).toHaveLength(0)
  })

  it('bewaart per blok en laat de rest van de dag staan, ook bij gelijktijdige aanvragen', async () => {
    const antwoorden = await Promise.all([
      beschikbaarRoute(req('an', { dagen: [{ dag: ZA, voormiddag: 'ja' }] })),
      beschikbaarRoute(req('an', { dagen: [{ dag: ZA, avond: 'nee', opmerking: 'moet weg om 17 u' }] })),
    ])
    expect(antwoorden.map((r) => r.status)).toEqual([200, 200])
    const [rij, ...rest] = await rijen(an)
    expect(rest).toHaveLength(0)
    expect(rij).toMatchObject({ voormiddag: 'ja', avond: 'nee', opmerking: 'moet weg om 17 u' })
    await beschikbaarRoute(req('an', { dagen: [{ dag: ZA, avond: null }] }))
    expect((await rijen(an))[0]).toMatchObject({ voormiddag: 'ja', avond: null, opmerking: 'moet weg om 17 u' })
  })

  it('weigert onzin en het verleden; zondagavond bestaat niet', async () => {
    const st = async (d: unknown) => (await beschikbaarRoute(req('an', { dagen: [d] }))).status
    expect(await st({ dag: '2026-02-31', voormiddag: 'ja' })).toBe(400)
    expect(await st({ dag: '2020-01-04', voormiddag: 'ja' })).toBe(400)
    expect(await st({ dag: ZA, voormiddag: 'misschien' })).toBe(400)
    const zo = shiftDateStr(ZA, 1)
    expect(await st({ dag: zo, namiddag: 'ja', avond: 'ja' })).toBe(200)
    expect((await rijen(an)).find((r) => r.dag === zo)?.avond ?? null).toBeNull()
  })

  it('de verantwoordelijke wijst toe; zegt de scheidsrechter daarna nee, dan hoort hij het één keer', async () => {
    expect((await toewijzingenRoute(req('verdeler', { toewijzingen: [{ matchId, officialId: an }] }))).status).toBe(200)
    const nee = { dagen: [{ dag: ZA, voormiddag: 'nee' }] }
    const r = (await (await beschikbaarRoute(req('an', nee))).json()) as { botsingen: { matchId: number }[] }
    expect(r.botsingen.map((b) => b.matchId)).toEqual([matchId])
    await beschikbaarRoute(req('an', nee))
    const m = await payload.count({ collection: 'meldingen', where: { and: [{ user: { equals: verdeler } }, { sleutel: { equals: `sr-kan-niet|${matchId}|${an}` } }] }, overrideAccess: true })
    expect(m.totalDocs).toBe(1)
  })

  it('bewaart de afspraken één keer per scheidsrechter; ze zijn niet publiek', async () => {
    const profiel = { vervoer: 'fiets', plaats: 'Snellegem', lat: 51.17, lng: 3.12, beperkt: true, terreinen: [1, '2', 'x'], maxPerDag: 2, notitie: 'intern' }
    expect((await profielRoute(req('verdeler', { officialId: bert, profiel: { ...profiel, terreinen: [] } }))).status).toBe(400)
    expect((await profielRoute(req('verdeler', { officialId: bert, profiel }))).status).toBe(200)
    expect((await profielRoute(req('verdeler', { officialId: bert, profiel: { ...profiel, maxPerDag: 99 } }))).status).toBe(200)
    const p = await payload.find({ collection: 'sr-profielen', where: { official: { equals: bert } }, depth: 0, overrideAccess: true })
    expect(p.docs).toHaveLength(1)
    expect(p.docs[0]).toMatchObject({ terreinen: [1, 2], maxPerDag: null, vervoer: 'fiets' })
    await expect(payload.find({ collection: 'sr-profielen', overrideAccess: false })).rejects.toThrow()
    await expect(payload.find({ collection: 'sr-beschikbaarheid', overrideAccess: false })).rejects.toThrow()
  })

  it('de scheidsrechter vult zelf in hoe hij komt; wat de verantwoordelijke afsprak, blijft', async () => {
    const dicht = await payload.create({ collection: 'clubs', data: { name: `Dicht ${STAMP}`, lat: 51.2, lng: 3.2 }, overrideAccess: true })
    const ver = await payload.create({ collection: 'clubs', data: { name: `Ver ${STAMP}`, lat: 50.7, lng: 4.4 }, overrideAccess: true })
    expect((await profielRoute(req('verdeler', { officialId: an, profiel: { nietClubs: [7], reeksen: ['U12A'], notitie: 'intern' } }))).status).toBe(200)
    expect((await eigenProfielRoute(req('lid', { profiel: {} }))).status).toBe(403)
    const mijn = { vervoer: 'tevoet', plaats: 'Brugge', lat: 51.21, lng: 3.22, beperkt: true, maxKm: 5, maxPerDag: 2, nietClubs: [], notitie: 'gehackt' }
    const r = (await (await eigenProfielRoute(req('an', { profiel: mijn }))).json()) as { profiel: Record<string, unknown> }
    expect(r.profiel).toMatchObject({ vervoer: 'tevoet', maxKm: 5, notitie: '', nietClubs: [] })
    const p = (await laadProfielen(payload)).get(an)!
    expect(p).toMatchObject({ vervoer: 'tevoet', maxKm: 5, maxPerDag: 2, nietClubs: [7], reeksen: ['U12A'], notitie: 'intern' })
    expect(p.zelfOp).toBeTruthy()
    // De afstand rekenen we telkens uit: enkel de clubs die dichtbij liggen (of waarvan we de plaats niet kennen).
    expect([p.terreinen.includes(Number(dicht.id)), p.terreinen.includes(Number(ver.id))]).toEqual([true, false])
    // De verantwoordelijke hoort het, hoogstens één keer per dag.
    await eigenProfielRoute(req('an', { profiel: { ...mijn, maxKm: 6 } }))
    const m = await payload.count({ collection: 'meldingen', where: { and: [{ user: { equals: verdeler } }, { titel: { contains: 'paste zijn voorkeuren aan' } }] }, overrideAccess: true })
    expect(m.totalDocs).toBe(1)
    // "Bij deze clubs" zonder club kan niet.
    expect((await eigenProfielRoute(req('an', { profiel: { ...mijn, maxKm: null, terreinen: [] } }))).status).toBe(400)
  })

  it('een scheidsrechter verwijderen neemt profiel en beschikbaarheid mee', async () => {
    await beschikbaarRoute(req('verdeler', { officialId: bert, dagen: [{ dag: ZA, voormiddag: 'ja' }] }))
    await payload.delete({ collection: 'officials', id: bert, overrideAccess: true })
    expect(await rijen(bert)).toHaveLength(0)
  })
})
