// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env.PLATFORM_OMGEVING = 'federatie-test'

import config from '@/payload.config'
import { POST as route } from '@/app/api/federatie/seizoen/route'
import { seizoenStartJaar } from '@/lib/registratie'
import { inschrijvingVanClub } from '@/lib/inschrijving'
import { buildReeksStandings, seizoenenVanReeks } from '@/lib/reeks-standings'
import { type SeizoenBeeld, seizoenRonde } from '@/lib/seizoen-server'

// Een seizoen afsluiten, met echte logins: twee reeksen, een gelijke stand bovenaan → testwedstrijd →
// eindstand vastleggen → erelijst, bel en inschrijving → op 1 juli schuiven de ploegen vanzelf door.
// Een oud seizoen, zodat andere testen in dezelfde databank er niet door lopen.

let payload: Payload
const S = Date.now()
const SEIZOEN = '2018-2019'
const PW = 'seizoen-12345'
const tok: Record<string, string> = {}
const uid: Record<string, number> = {}
const clubs: number[] = []
const teams: number[] = []

async function login(wie: string, data: Record<string, unknown>) {
  const u = await payload.create({ collection: 'users', data: { email: `sz-${wie}-${S}@test.be`, password: PW, ...data } as never, overrideAccess: true })
  uid[wie] = Number(u.id)
  tok[wie] = String((await payload.login({ collection: 'users', data: { email: `sz-${wie}-${S}@test.be`, password: PW } })).token)
}
const doe = async (body: Record<string, unknown>, wie = 'fed') => {
  const r = await route(new Request('http://localhost/api/federatie/seizoen', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok[wie] ? { Authorization: `JWT ${tok[wie]}` } : {}) }, body: JSON.stringify({ seizoen: SEIZOEN, ...body }) }))
  return { status: r.status, ...((await r.json()) as { beeld?: SeizoenBeeld; error?: string }) }
}
/** Snelscore: elk punt een doelpunt. */
const punten = (side: 'home' | 'away', n: number) => Array.from({ length: n }, (_, i) => ({ id: `${side}${i}`, side, points: 1, half: 1, clock: i, playerId: null }))
const wedstrijd = (reeks: string, thuis: number, uit: number, h: number, a: number, over: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'matches',
    data: { homeTeam: thuis, awayTeam: uit, date: '2019-02-02T14:00:00.000Z', reeks, status: 'finished', simpleScore: { goals: [...punten('home', h), ...punten('away', a)], crosses: { home: 0, away: 0 } }, ...over } as never,
    overrideAccess: true,
  })
const reeksVan = async (t: number) => (await payload.findByID({ collection: 'teams', id: t, depth: 0, overrideAccess: true })).reeks

describe('seizoen afsluiten', () => {
  // De instelling is van alle tests samen: na afloop staat ze weer zoals ervoor.
  let vorige: { startYear?: unknown }
  afterAll(() => payload.updateGlobal({ slug: 'season', data: { startYear: vorige.startYear ?? seizoenStartJaar(new Date()) } as never, overrideAccess: true }))
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    vorige = (await payload.findGlobal({ slug: 'season', depth: 0 })) as typeof vorige
    await payload.create({ collection: 'users', data: { email: `sz-eerste-${S}@test.be`, password: PW }, overrideAccess: true })
    for (let i = 0; i < 5; i++) {
      const c = await payload.create({ collection: 'clubs', data: { name: `Seizoen ${i} ${S}` } as never, overrideAccess: true })
      clubs.push(Number(c.id))
      const t = await payload.create({ collection: 'teams', data: { name: `SZ ${i} ${S}`, club: c.id, reeks: i < 2 ? '1NAH' : '2NAH', category: 'senioren' } as never, overrideAccess: true })
      teams.push(Number(t.id))
    }
    await login('fed', { roles: ['federatie'] })
    await login('club', { roles: ['club-beheerder'], club: clubs[2] })
    // 1NAH: ploeg 0 wint. 2NAH: 2 en 3 eindigen gelijk (2 met het beste saldo), 4 laatste.
    await wedstrijd('1NAH', teams[0]!, teams[1]!, 20, 5)
    await wedstrijd('2NAH', teams[2]!, teams[4]!, 40, 2)
    await wedstrijd('2NAH', teams[3]!, teams[4]!, 9, 8)
    await wedstrijd('2NAH', teams[2]!, teams[3]!, 7, 7)
  }, 120_000)

  it('is enkel voor de federatie', async () => {
    expect((await doe({ actie: 'vastleggen' }, 'niemand')).status).toBe(401)
    expect((await doe({ actie: 'vastleggen' }, 'club')).status).toBe(403)
  })

  it('telt enkel dat seizoen, en kent de seizoenen van een reeks', async () => {
    await wedstrijd('2NAH', teams[4]!, teams[2]!, 30, 1, { date: '2017-11-04T14:00:00.000Z' })
    const s = await buildReeksStandings(payload, '2NAH', SEIZOEN)
    expect(s.standings.map((r) => [r.teamId, r.points])).toEqual([[teams[2], 7], [teams[3], 7], [teams[4], 4]])
    expect(await seizoenenVanReeks(payload, '2NAH')).toEqual(expect.arrayContaining([SEIZOEN, '2017-2018']))
  })

  it('weigert vast te leggen zolang er een testwedstrijd nodig is', async () => {
    const r = await doe({ actie: 'vastleggen' })
    expect(r.status).toBe(409)
    expect(r.error).toContain('testwedstrijd')
  })

  it('plant de testwedstrijd, met vijf dagen vooraf, en telt ze niet in de stand', async () => {
    // De datum moet in het seizoen vallen: een oud seizoen plant dus niets meer.
    expect((await doe({ actie: 'test', reeks: '2NAH', thuis: teams[2], uit: teams[3], datum: '2019-05-11T13:00:00.000Z' })).error).toContain('5 dagen')
    await wedstrijd('andere', teams[2]!, teams[3]!, 6, 9, { testVoor: '2NAH', plaats: 'Neutraal', date: '2019-05-11T13:00:00.000Z', seizoen: SEIZOEN })
    const s = await buildReeksStandings(payload, '2NAH', SEIZOEN)
    expect(s.standings[0]).toMatchObject({ points: 7, played: 2 })
    const r = await doe({ actie: 'naar', ploeg: teams[4], reeks: 'LD' })
    expect(r.status).toBe(400)
  })

  it('legt de eindstand vast: erelijst, bel van de club, en de inschrijving vertrekt van de nieuwe reeks', async () => {
    const r = await doe({ actie: 'vastleggen' })
    expect(r.error).toBeUndefined()
    const nh2 = r.beeld!.reeksen.find((x) => x.reeks === '2NAH')!
    expect(nh2.kampioen).toBe(teams[3])
    expect(nh2.stijgt).toEqual([teams[3]])
    expect(r.beeld!.reeksen.find((x) => x.reeks === '1NAH')!.daalt).toEqual([teams[1]])
    const er = await payload.find({ collection: 'kampioenen', where: { seizoen: { equals: SEIZOEN } }, overrideAccess: true })
    expect(er.docs[0]!.reeksen.map((x) => x.kampioen)).toEqual(expect.arrayContaining([`SZ 0 ${S}`, `SZ 3 ${S}`]))
    // Nog niet doorgeschoven: de bekerfinales spelen nog met de oude reeks.
    expect(await reeksVan(teams[3]!)).toBe('2NAH')
    const ronde = await payload.create({ collection: 'inschrijvingsrondes', data: { seizoen: '2019-2020', deadline: '2019-06-15T10:00:00.000Z', eersteWeekend: '2019-09-14', laatsteWeekend: '2020-04-25', status: 'open' } as never, overrideAccess: true })
    expect((await inschrijvingVanClub(payload, Number(ronde.id), clubs[3]!)).ploegen[0]!.reeks).toBe('1NAH')
    expect((await doe({ actie: 'kampioen', reeks: '1NAH', ploeg: teams[1] })).status).toBe(409)
  })

  it('schuift op 1 juli vanzelf door, één keer, en zet het startjaar', async () => {
    await payload.updateGlobal({ slug: 'season', data: { startYear: 2018 }, overrideAccess: true })
    expect(await seizoenRonde(payload, new Date('2019-06-30T06:00:00.000Z'))).toBe(0)
    expect(await seizoenRonde(payload, new Date('2019-07-01T06:00:00.000Z'))).toBe(2)
    expect([await reeksVan(teams[3]!), await reeksVan(teams[1]!), await reeksVan(teams[2]!)]).toEqual(['1NAH', '2NAH', '2NAH'])
    expect((await payload.findGlobal({ slug: 'season' })).startYear).toBe(2019)
    expect(await seizoenRonde(payload, new Date('2019-07-02T06:00:00.000Z'))).toBe(0)
    // De stand van vorig seizoen toont wie er toen speelde, niet wie er nu in de reeks zit.
    const s = await buildReeksStandings(payload, '2NAH', SEIZOEN)
    expect(s.standings.map((r) => r.teamId)).toEqual([teams[2], teams[3], teams[4]])
  })

  it('heropenen zet de reeksen terug', async () => {
    expect((await doe({ actie: 'heropenen' })).status).toBe(200)
    expect(await reeksVan(teams[3]!)).toBe('2NAH')
    // Weigeren te stijgen: zes strafpunten in het nieuwe seizoen.
    await doe({ actie: 'weigert', ploeg: teams[3], aan: true })
    const r = await doe({ actie: 'vastleggen' })
    expect(r.beeld!.reeksen.find((x) => x.reeks === '2NAH')!.stijgt).toEqual([])
    await wedstrijd('2NAH', teams[3]!, teams[2]!, 9, 1, { date: '2019-10-05T13:00:00.000Z' })
    const s = await buildReeksStandings(payload, '2NAH', '2019-2020')
    expect(s.standings.find((x) => x.teamId === teams[3])!.points).toBe(-2)
    expect((await doe({ actie: 'heropenen' })).status).toBe(409)
  })
})
