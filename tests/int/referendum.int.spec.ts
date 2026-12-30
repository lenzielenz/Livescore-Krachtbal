// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { describe, it, beforeAll, expect, vi } from 'vitest'

// Inlog als dubbel: de Authorization-header bevat de gebruiker als JSON.
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => {
    const a = req.headers.get('authorization')
    return a ? JSON.parse(a) : null
  },
}))

import config from '@/payload.config'
import { POST as beheer } from '@/app/api/federatie/referendum/route'
import { GET as namenGet, POST as namenPost } from '@/app/api/referendum/namen/route'
import { POST as stemPost } from '@/app/api/referendum/stem/route'
import { clubTaken } from '@/lib/club-taken'
import { dateStrBE, shiftDateStr } from '@/lib/datetime'

// Een volledige ronde door de echte routes: de federatie vraagt namen, de clubs geven ze door, pas dan start het stemmen
// (met de persoonlijke link of een login), één keer per speler, sluiten, bekendmaken → de winnaar staat in het archief.

let payload: Payload
const STAMP = Date.now()
const REEKS = 'RHC'
const SEIZOEN = '2091-2092'
const spelers: { id: number; club: number }[] = []
const fed = { id: 1, roles: ['federatie'] }

const req = (wie: unknown, body?: unknown) =>
  new Request('http://localhost/x', {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(wie ? { authorization: JSON.stringify(wie) } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
const als = (i: number) => ({ id: 1000 + i, roles: ['club-lid'], player: spelers[i].id })

describe('referendum', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.delete({ collection: 'referendum-rondes', where: { status: { in: ['doorgeven', 'open'] } }, overrideAccess: true }).catch(() => null)
    await payload.delete({ collection: 'referendum-rondes', where: { seizoen: { equals: SEIZOEN } }, overrideAccess: true }).catch(() => null)
    await payload.delete({ collection: 'matches', where: { reeks: { equals: REEKS } }, overrideAccess: true }).catch(() => null)
    await payload.delete({ collection: 'teams', where: { reeks: { equals: REEKS } }, overrideAccess: true }).catch(() => null)
    const ploegen: number[] = []
    for (const c of [1, 2, 3, 4]) {
      const club = await payload.create({ collection: 'clubs', data: { name: `Ref club ${c} ${STAMP}` }, overrideAccess: true })
      const team = await payload.create({ collection: 'teams', data: { name: `Ref ${c} ${STAMP}`, club: club.id, category: 'senioren', reeks: REEKS }, overrideAccess: true })
      ploegen.push(Number(team.id))
      for (const n of [1, 2]) {
        const p = await payload.create({
          collection: 'players',
          data: { name: `Ref speler ${c}${n}`, team: team.id, shirtNumber: n, birthDate: n === 1 ? '2000-01-01' : '2010-01-01' },
          overrideAccess: true,
        })
        spelers.push({ id: Number(p.id), club: Number(club.id) })
      }
    }
    // Twee afgelopen wedstrijden; de scheidsrechter bevestigde dat iedereen speelde.
    for (const [a, b] of [
      [0, 1],
      [2, 3],
    ]) {
      const m = await payload.create({
        collection: 'matches',
        data: { homeTeam: ploegen[a], awayTeam: ploegen[b], date: '2091-10-01T12:00:00Z', seizoen: SEIZOEN, status: 'finished', goalAreaDepth: 10, reeks: REEKS },
        overrideAccess: true,
      })
      const rij = (i: number) => ({ player: spelers[i].id, rugnummer: (i % 2) + 1, deelgenomen: true })
      await payload.create({
        collection: 'matchsheets',
        data: { match: m.id, status: 'concept', homeLineup: [rij(a * 2), rij(a * 2 + 1)], awayLineup: [rij(b * 2), rij(b * 2 + 1)] },
        overrideAccess: true,
      })
    }
  }, 120_000)

  let rondeId = 0
  const tot = shiftDateStr(dateStrBE(), 7)
  const clubs = () => [...new Set(spelers.map((s) => s.club))]
  const staf = (club: number) => ({ id: 2000 + club, roles: ['club-beheerder'], club })
  const lees = async (r: Response) => ({ status: r.status, d: (await r.json()) as Record<string, any> })
  const deelnemer = async (i: number) =>
    (await payload.find({ collection: 'referendum-deelnemers', where: { and: [{ ronde: { equals: rondeId } }, { speler: { equals: spelers[i].id } }] }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
  const regels = (keuze: number[]) => [5, 4, 3, 2, 1].map((p, j) => ({ speler: spelers[keuze[j]].id, punten: p }))

  it('de federatie vraagt de clubs hun namen; de club ziet het als taak', async () => {
    const vraag = { actie: 'vraag', seizoen: SEIZOEN, reeksHeren: REEKS, reeksDames: 'RDB', aantal: 2, tot }
    expect((await beheer(req(staf(clubs()[0]), vraag))).status).toBe(403)
    expect((await beheer(req(fed, { ...vraag, tot: '2020-01-01' }))).status).toBe(400)
    const r = await lees(await beheer(req(fed, vraag)))
    expect(r.status).toBe(200)
    rondeId = r.d.id
    expect((await clubTaken(payload, clubs()[0])).some((t) => t.sleutel === 'referendum')).toBe(true)
    expect((await lees(await stemPost(req(als(0), { actie: 'open' })))).d.stand).toBe('straks')
  })

  it('een club geeft enkel eigen spelers door, hoogstens het gevraagde aantal', async () => {
    const [een, twee] = clubs()
    const namen = await lees(await namenGet(req(staf(een))))
    expect(namen.d.lijsten).toHaveLength(1)
    expect(namen.d.lijsten[0].keuze.map((n: { id: number }) => n.id).sort()).toEqual([spelers[0].id, spelers[1].id].sort())
    // Speler 2 van elke club is geboren in 2010.
    expect(namen.d.lijsten[0].keuze.find((n: { id: number }) => n.id === spelers[1].id).belofte).toBe(true)
    const geef = (wie: unknown, body: object) => namenPost(req(wie, { competitie: 'heren', ...body }))
    expect((await geef(staf(een), { spelers: [{ id: spelers[2].id, email: '' }] })).status).toBe(400)
    expect((await geef(staf(een), { club: twee, spelers: [{ id: spelers[2].id, email: '' }] })).status).toBe(403)
    expect((await geef(staf(een), { spelers: [{ id: spelers[0].id, email: 'geen adres' }] })).status).toBe(400)
    expect((await geef({ id: 9, roles: ['club-lid'], club: een }, { spelers: [{ id: spelers[0].id, email: '' }] })).status).toBe(403)
    expect((await geef(staf(een), { spelers: [{ id: spelers[0].id, email: 'a@proef.test' }] })).status).toBe(200)
    // Nog te vroeg: met namen van één club valt er niets te kiezen.
    expect((await beheer(req(fed, { actie: 'start', rondeId, tot }))).status).toBe(409)
    // Opnieuw doorgeven vervangt de lijst.
    expect((await geef(staf(een), { spelers: [{ id: spelers[0].id, email: '' }, { id: spelers[1].id, email: '' }] })).status).toBe(200)
    expect((await clubTaken(payload, een)).some((t) => t.sleutel === 'referendum')).toBe(false)
    // De federatie vult de rest zelf in.
    for (const club of clubs().slice(1)) {
      const eigen = spelers.filter((s) => s.club === club)
      expect((await geef(fed, { club, spelers: eigen.map((s) => ({ id: s.id, email: '' })) })).status).toBe(200)
    }
    expect((await payload.count({ collection: 'referendum-deelnemers', where: { ronde: { equals: rondeId } } })).totalDocs).toBe(8)
  })

  it('pas dan start het stemmen, en geeft er niemand nog namen door', async () => {
    expect((await stemPost(req(als(0), { actie: 'indienen', regels: regels([2, 3, 4, 5, 6]) }))).status).toBe(409)
    expect((await beheer(req(fed, { actie: 'start', rondeId, tot }))).status).toBe(200)
    expect((await beheer(req(fed, { actie: 'start', rondeId, tot }))).status).toBe(409)
    expect((await namenPost(req(staf(clubs()[0]), { competitie: 'heren', spelers: [{ id: spelers[0].id, email: '' }] }))).status).toBe(409)
  })

  it('wie niet op de lijst staat, stemt niet', async () => {
    expect((await lees(await stemPost(req(null, { actie: 'open' })))).d.stand).toBe('inloggen')
    expect((await lees(await stemPost(req({ id: 5, roles: ['viewer'] }, { actie: 'open' })))).d.stand).toBe('niet')
    expect((await lees(await stemPost(req(null, { actie: 'open', token: 'x'.repeat(32) })))).d.stand).toBe('niet')
    expect((await stemPost(req({ id: 5, roles: ['viewer'] }, { actie: 'indienen', regels: regels([2, 3, 4, 5, 6]) }))).status).toBe(403)
  })

  it('de persoonlijke link opent de stembrief zonder login; de federatie ziet dat hij open ging', async () => {
    const link = (await lees(await beheer(req(fed, { actie: 'link', deelnemer: (await deelnemer(0)).id })))).d.link as string
    const token = link.split('/').pop()
    const brief = await lees(await stemPost(req(null, { actie: 'open', token })))
    expect(brief.d.stand).toBe('stemmen')
    expect(brief.d.clubs.flatMap((c: { spelers: { id: number }[] }) => c.spelers.map((s) => s.id)).sort()).toEqual(spelers.slice(2).map((s) => s.id).sort())
    expect((await deelnemer(0)).geopendOp).toBeTruthy()
    expect((await deelnemer(0)).gestemdOp).toBeFalsy()

    // De eigen club kan niet, en een foute stem telt niet als ingediend.
    expect((await stemPost(req(null, { actie: 'indienen', token, regels: regels([0, 1, 2, 3, 4]) }))).status).toBe(400)
    expect((await stemPost(req(null, { actie: 'indienen', token, regels: regels([2, 3, 4, 5, 6]) }))).status).toBe(200)
    expect((await deelnemer(0)).gestemdOp).toBeTruthy()
    // Ingediend is definitief: niet met de link, niet met de login.
    expect((await stemPost(req(null, { actie: 'indienen', token, regels: regels([3, 2, 4, 5, 6]) }))).status).toBe(409)
    expect((await stemPost(req(als(0), { actie: 'indienen', regels: regels([3, 2, 4, 5, 6]) }))).status).toBe(409)
    const na = await lees(await stemPost(req(null, { actie: 'open', token })))
    expect(na.d.stand).toBe('gestemd')
    // Op wie hij stemde, komt nergens terug.
    expect(Object.keys(na.d).sort()).toEqual(['naam', 'op', 'prijs', 'seizoen', 'stand'])
    expect((await beheer(req(fed, { actie: 'link', deelnemer: (await deelnemer(0)).id }))).status).toBe(409)
  })

  it('niemand leest stemmen, ook de federatie niet', async () => {
    const r = await payload.find({ collection: 'referendum-stemmen', overrideAccess: false, user: { id: 1, roles: ['federatie'], collection: 'users' } as never }).catch(() => ({ docs: [] }))
    expect(r.docs).toHaveLength(0)
  })

  it('sluiten en bekendmaken: de winnaar komt in het archief, adressen en links verdwijnen', async () => {
    expect((await stemPost(req(als(1), { actie: 'indienen', regels: regels([2, 4, 3, 5, 7]) }))).status).toBe(200)
    expect((await stemPost(req(als(4), { actie: 'indienen', regels: regels([2, 0, 1, 6, 7]) }))).status).toBe(200)
    expect((await payload.count({ collection: 'referendum-stemmen', where: { ronde: { equals: rondeId } } })).totalDocs).toBe(3)
    expect((await beheer(req(fed, { actie: 'publiceren', rondeId }))).status).toBe(409)
    expect((await beheer(req(fed, { actie: 'sluit', rondeId }))).status).toBe(200)
    expect((await stemPost(req(als(5), { actie: 'indienen', regels: regels([2, 0, 1, 6, 7]) }))).status).toBe(409)
    // Heropenen kan tot de bekendmaking; wie al stemde, stemt geen tweede keer.
    expect((await beheer(req(fed, { actie: 'heropen', rondeId, tot }))).status).toBe(200)
    expect((await stemPost(req(als(1), { actie: 'indienen', regels: regels([2, 4, 3, 5, 7]) }))).status).toBe(409)
    await beheer(req(fed, { actie: 'sluit', rondeId }))

    const { d } = await lees(await beheer(req(fed, { actie: 'publiceren', rondeId })))
    // Speler 2 (club 2) kreeg 3× 5 punten.
    expect(d.winnaars.find((w: { prijs: string }) => w.prijs === 'Speler van het jaar')?.naam).toBe('Ref speler 21')
    const archief = (await payload.find({ collection: 'referendum-awards', where: { prijs: { equals: 'Speler van het jaar' } }, limit: 1 })).docs[0]
    expect(archief.winnaars?.find((w) => w.jaar === SEIZOEN)?.naam).toBe('Ref speler 21')
    // Belofte (jonger dan 21): enkel de spelers geboren in 2010 tellen.
    expect(d.winnaars.find((w: { prijs: string }) => w.prijs === 'Belofte van het jaar (jongens)')?.naam).toMatch(/2$/)
    expect((await deelnemer(0)).token).toBeFalsy()
    expect((await beheer(req(fed, { actie: 'heropen', rondeId, tot }))).status).toBe(409)
  })
})
