// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { POST as actieRoute } from '@/app/api/match/[id]/action/route'
import { POST as rechtRoute } from '@/app/api/rechten/route'
import { mayScoreMatch } from '@/lib/api-auth'
import { ensureDemoMatch } from '@/lib/demo'
import { buildMatchSheet, buildMatchState, buildTimeline } from '@/lib/match-engine'
import { testId, testNaam } from '@/lib/testspelers'
import { testRecht } from '@/lib/testspelers-server'
import config from '@/payload.config'

// Vijf testspelers per ploeg in de supportersmodus, enkel voor wie dat recht kreeg.

const S = Date.now()
const PW = 'geheim-123'
let payload: Payload
const tok: Record<string, string> = {}
const u: Record<string, { id: number; roles: string[] }> = {}
let match = 0
let match2 = 0
const zetModus = (scoreMode: 'federatie' | 'supporters') => payload.updateGlobal({ slug: 'settings', data: { scoreMode } as never, overrideAccess: true })
const doe = async (wie: string, body: object, m = match) => {
  const r = await actieRoute(new Request('http://localhost/api', { method: 'POST', headers: { Authorization: `JWT ${tok[wie]}` }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: String(m) }) })
  return { s: r.status, j: await r.json() }
}
const doel = (wie: string, id: number, side = 'home', points = 1, m = match) => doe(wie, { action: 'simplegoal', side, points, playerId: id }, m)

describe('testspelers in de supportersmodus', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const user = async (n: string, roles: string[]) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@ts.be`, password: PW, name: n, roles } as never, overrideAccess: true })
      u[n] = { id: Number(d.id), roles }
      tok[n] = String((await payload.login({ collection: 'users', data: { email: `${n}-${S}@ts.be`, password: PW } })).token)
    }
    await user('eerste', ['viewer']) // het allereerste account van een lege databank wordt admin
    await user('admin', ['admin'])
    await user('tester', ['viewer'])
    await user('fan', ['viewer'])
    const ploeg = async (n: string) => {
      const c = await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })
      return Number((await payload.create({ collection: 'teams', data: { name: `${n} ${S}`, club: c.id, category: 'senioren', reeks: 'LH' } as never, overrideAccess: true })).id)
    }
    const [a, b] = [await ploeg('TS A'), await ploeg('TS B')]
    const maak = async () => Number((await payload.create({ collection: 'matches', data: { homeTeam: a, awayTeam: b, reeks: 'LH', date: new Date().toISOString(), status: 'scheduled', goalAreaDepth: 10 } as never, overrideAccess: true })).id)
    match = await maak()
    match2 = await maak()
    await zetModus('supporters')
  }, 90_000)
  afterAll(() => zetModus('federatie'))

  it('het recht: toegekend = aan, admin = zelf aanzetten, anderen niets', async () => {
    const geef = (wie: string) => rechtRoute(new Request('http://localhost/api', { method: 'POST', headers: { Authorization: `JWT ${tok[wie]}` }, body: JSON.stringify({ userId: u.tester!.id, functie: 'testspelers' }) }))
    expect((await geef('fan')).status).toBe(403)
    expect(await testRecht(payload, u.tester)).toBeNull()
    expect((await geef('admin')).status).toBe(200)
    expect(await testRecht(payload, u.tester)).toBe('aan')
    expect(await testRecht(payload, u.admin)).toBe('uit')
    expect(await testRecht(payload, u.fan)).toBeNull()
    expect(await testRecht(payload, null)).toBeNull()
  })

  it('zonder het recht geen testspelers; een gewoon doelpunt blijft kunnen', async () => {
    expect((await doel('fan', testId('home', 1))).s).toBe(403)
    expect((await doe('fan', { action: 'setlineup', side: 'home', playerIds: [5, 2, 3, 4].map((n) => testId('home', n)) })).s).toBe(403)
    expect((await doe('fan', { action: 'setcaptain', side: 'home', playerId: testId('home', 2) })).s).toBe(403)
    expect(await doe('fan', { action: 'simplegoal', side: 'home', points: 1 }, match2)).toMatchObject({ s: 200, j: { score: { home: 1 }, test: null } })
  })

  it('doelpunten, wissel, kapitein en ondoen', async () => {
    expect((await doe('tester', { action: 'simplestart' })).s).toBe(200)
    expect(await doel('tester', testId('home', 3))).toMatchObject({ s: 200, j: { score: { home: 1, away: 0 } } })
    expect((await doel('tester', testId('away', 2), 'away', 2)).j.score).toEqual({ home: 1, away: 2 })
    expect((await doel('tester', testId('away', 2), 'home')).s).toBe(400)
    expect((await doel('tester', -99)).s).toBe(400)
    const w = await doe('tester', { action: 'setlineup', side: 'home', playerIds: [5, 2, 3, 4].map((n) => testId('home', n)) })
    expect(w.j.test.veld.home).toEqual([5, 2, 3, 4].map((n) => testId('home', n)))
    expect((await doe('tester', { action: 'setlineup', side: 'home', playerIds: [testId('home', 1), testId('home', 2)] })).s).toBe(400)
    expect((await doe('tester', { action: 'setlineup', side: 'home', playerIds: [1, 2, 3, 4].map((n) => testId('away', n)) })).s).toBe(400)
    expect((await doe('tester', { action: 'setcaptain', side: 'home', playerId: testId('home', 5) })).j.test.kapitein.home).toBe(testId('home', 5))
    const na = await doel('tester', testId('home', 5), 'home', 2)
    expect(na.j.test.verloop.map((r: { soort: string }) => r.soort)).toEqual(['doel', 'doel', 'wissel', 'doel'])
    // Een kruisje of ondoen laat de opstelling staan.
    await doe('tester', { action: 'simplecross', side: 'home', delta: 1 })
    const o = await doe('tester', { action: 'simpleundo', side: 'home' })
    expect(o.j).toMatchObject({ score: { home: 1, away: 2 }, crosses: { home: 1 } })
    expect(o.j.test.veld.home[0]).toBe(testId('home', 5))
    expect(o.j.test.verloop).toHaveLength(3)
  })

  it('het publiek ziet enkel de stand; niets komt bij echte spelers of op het blad', async () => {
    const [lijn, blad] = [JSON.stringify(await buildTimeline(payload, match)), JSON.stringify(await buildMatchSheet(payload, match))]
    for (const n of [1, 2, 3, 4, 5]) for (const side of ['home', 'away'] as const) for (const tekst of [lijn, blad]) expect(tekst).not.toContain(testNaam(side, n))
    const m = await payload.findByID({ collection: 'matches', id: match, depth: 0, overrideAccess: true })
    expect([m.homeLineup ?? [], m.homeCaptain ?? null]).toEqual([[], null])
    expect((await payload.count({ collection: 'match-events', where: { and: [{ match: { equals: match } }, { type: { equals: 'substitution' } }] }, overrideAccess: true })).totalDocs).toBe(0)
  })

  it('na het einde ligt alles vast; terugzetten wist ook de testspelers', async () => {
    await payload.update({ collection: 'matches', id: match, data: { status: 'finished' } as never, overrideAccess: true })
    expect((await doe('tester', { action: 'setlineup', side: 'home', playerIds: [1, 2, 3, 4].map((n) => testId('home', n)) })).s).toBe(400)
    expect((await doe('tester', { action: 'setcaptain', side: 'home', playerId: testId('home', 2) })).s).toBe(400)
    expect((await doel('tester', testId('home', 2))).s).toBeGreaterThanOrEqual(400)
    expect((await doe('fan', { action: 'simplegoal', side: 'home', points: 1 })).s).toBeGreaterThanOrEqual(400)
    await payload.update({ collection: 'matches', id: match, data: { status: 'live' } as never, overrideAccess: true })
    expect((await doe('admin', { action: 'reset' })).s).toBe(200)
    expect((await buildMatchState(payload, match)).test).toBeNull()
  })

  it('de testwedstrijd is er enkel voor wie mag testen, en staat niet tussen de clubs', async () => {
    const d = await ensureDemoMatch(payload)
    expect(await mayScoreMatch(payload, u.tester as never, d)).toBe(true)
    expect(await mayScoreMatch(payload, u.fan as never, d)).toBe(false)
    expect(await mayScoreMatch(payload, null, d)).toBe(false)
    expect((await doel('tester', testId('home', 4), 'home', 2, d)).j.score.home).toBe(2)
    expect((await doel('fan', testId('home', 4), 'home', 2, d)).s).toBe(403)
    const club = await payload.find({ collection: 'clubs', where: { name: { equals: 'Demo Club' } }, depth: 0, overrideAccess: true })
    expect(club.docs.map((c) => c.analyseOnly)).toEqual([true])
  })

  it('in de federatiemodus bestaan ze niet', async () => {
    await zetModus('federatie')
    expect(await testRecht(payload, u.tester)).toBeNull()
    expect(await testRecht(payload, u.admin)).toBeNull()
    expect((await doel('admin', testId('home', 1), 'home', 1, match2)).s).toBe(403)
    await zetModus('supporters')
  })
})
