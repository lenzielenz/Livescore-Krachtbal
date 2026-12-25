// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET as lineupGet, POST as lineupPost } from '@/app/api/matchsheet/[matchId]/lineup/route'
import { boeteVoorstellen } from '@/lib/boetes'
import { buildMatchState, startMatch } from '@/lib/match-engine'
import { opstellingHerinneringen } from '@/lib/opstelling'
import { laadVerdeling, verdeel, zetCoach } from '@/lib/ploegen-verdelen-server'
import config from '@/payload.config'

// De club verdeelt haar spelers over de ploegen en coaches, de coach maakt zijn opstelling en de wedstrijd start ermee.

const S = Date.now()
const DAG = 86_400_000
let payload: Payload
const id: Record<string, number> = {}
const u: Record<string, { id: unknown } & Record<string, unknown>> = {}
const tok: Record<string, string> = {}
const PW = 'geheim-123'
const titels = async (wie: string) => (await payload.find({ collection: 'meldingen', where: { user: { equals: id[`u_${wie}`] } }, sort: 'id', limit: 0, pagination: false, depth: 0, overrideAccess: true })).docs.map((d) => d.titel)
const speler = (n: string) => payload.findByID({ collection: 'players', id: id[n]!, depth: 0, overrideAccess: true })
const zetModus = (scoreMode: 'federatie' | 'supporters') => payload.updateGlobal({ slug: 'settings', data: { scoreMode } as never, overrideAccess: true })
const p = (m: number) => ({ params: Promise.resolve({ matchId: String(m) }) })
const lees = async (wie: string, m: number, side = 'home') => {
  const r = await lineupGet(new Request(`http://localhost/api?side=${side}`, { headers: { Authorization: `JWT ${tok[wie]}` } }), p(m))
  return { s: r.status, j: await r.json() }
}
const zet = async (wie: string, m: number, spelers: number[], extra: object = {}) => {
  const r = await lineupPost(new Request('http://localhost/api', { method: 'POST', headers: { Authorization: `JWT ${tok[wie]}` }, body: JSON.stringify({ side: 'home', players: spelers.map((x, i) => ({ player: x, rugnummer: i + 1 })), ...extra }) }), p(m))
  return { s: r.status, j: await r.json() }
}
const stap = (n: string, van: string, naar: string) => ({ speler: id[n], van: id[van], naar: id[naar] })

describe('verdelen, opstellen, starten', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await zetModus('federatie')
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    id.club = await club('PO Thuis')
    id.club2 = await club('PO Uit')
    const team = async (k: string, c: number, category: string, reeks: string) => (id[k] = Number((await payload.create({ collection: 'teams', data: { name: `${k} ${S}`, club: c, category, reeks } as never, overrideAccess: true })).id))
    await team('A', id.club, 'senioren', 'LH')
    await team('B', id.club, 'senioren', 'RHB')
    await team('J14', id.club, 'U14', 'U14J')
    await team('J16', id.club, 'U16', 'U16J')
    await team('X', id.club2, 'senioren', 'LH')
    const maak = async (k: string, t: string, nr: number, jaar: number, extra: object = {}) =>
      (id[k] = Number((await payload.create({ collection: 'players', data: { name: `${k} ${S}`, team: id[t], shirtNumber: nr, vergunningsstatus: 'geldig', medischAttest: true, birthDate: `${jaar}-06-06`, ...extra } as never, overrideAccess: true })).id))
    for (let i = 1; i <= 6; i++) await maak(`a${i}`, 'A', i, 1995)
    await maak('b1', 'B', 1, 1995)
    await maak('geen', 'A', 9, 1995, { vergunningsstatus: 'geen', medischAttest: false })
    const j = new Date().getFullYear()
    await maak('jong', 'J14', 4, j - 13)
    for (let i = 1; i <= 4; i++) await maak(`x${i}`, 'X', i, 1995)
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@po.be`, password: PW, name: n, ...data } as never, overrideAccess: true })
      id[`u_${n}`] = Number(d.id)
      u[n] = { ...data, id: d.id }
      tok[n] = String((await payload.login({ collection: 'users', data: { email: `${n}-${S}@po.be`, password: PW } })).token)
    }
    await user('eerste', { roles: ['viewer'] }) // het allereerste account van een lege databank wordt admin
    await user('beheer', { roles: ['club-beheerder'], club: id.club })
    await user('jeugd', { roles: ['club-lid'], club: id.club, clubFuncties: ['jeugdverantwoordelijke'] })
    await user('coachA', { roles: ['club-lid'], club: id.club, clubFuncties: ['coach'], functieTeams: [id.A] })
    await user('coachB', { roles: ['club-lid'], club: id.club, clubFuncties: ['coach'], functieTeams: [id.B] })
    await user('ander', { roles: ['club-beheerder'], club: id.club2 })
    await user('fan', { roles: ['viewer'], club: id.club })
    await user('ouder', { roles: ['viewer'], kinderen: [id.a1] })
    await user('ouder2', { roles: ['viewer'], kinderen: [id.a2] })
    const match = async (dagen: number, extra: object = {}) =>
      Number((await payload.create({ collection: 'matches', data: { homeTeam: id.A, awayTeam: id.X, reeks: 'LH', date: new Date(Date.now() + dagen * DAG).toISOString(), status: 'scheduled', goalAreaDepth: 10, ...extra } as never, overrideAccess: true })).id)
    id.m = await match(1)
    id.m2 = await match(8)
    id.m3 = await match(15)
  }, 120_000)
  afterAll(() => zetModus('federatie'))

  it('ieder ziet zijn eigen ploegen; enkel wie verdeelt, mag verdelen', async () => {
    const b = await laadVerdeling(payload, u.beheer!)
    expect(b?.ploegen.map((x) => x.id)).toEqual([id.A, id.B, id.J16, id.J14])
    expect(b?.verdeelt).toBe(true)
    expect(b?.accounts.map((a) => a.id)).toContain(id.u_fan)
    const c = await laadVerdeling(payload, u.coachA!)
    expect(c?.ploegen.map((x) => x.id)).toEqual([id.A])
    expect([c?.verdeelt, c?.accounts, c?.ploegen[0]?.volgende?.match]).toEqual([false, [], id.m])
    expect(await laadVerdeling(payload, u.fan!)).toBeNull()
    expect(await laadVerdeling(payload, null)).toBeNull()
  })

  it('coach, supporter en een andere club verdelen niets; de jeugdverantwoordelijke enkel de jeugd', async () => {
    for (const wie of ['coachA', 'fan', 'ander', 'jeugd']) expect(await verdeel(payload, u[wie]!, [stap('a6', 'A', 'B')]), wie).toMatchObject({ ok: false, status: 403 })
    expect(await verdeel(payload, u.beheer!, [stap('a6', 'A', 'X')])).toMatchObject({ ok: false, status: 403 })
    expect(await verdeel(payload, u.jeugd!, [stap('jong', 'J14', 'J16')])).toMatchObject({ ok: true })
    expect((await speler('jong')).team).toBe(id.J16)
  })

  it('alles of niets: past er één niet, of verhuisde iemand intussen, dan verandert er niets', async () => {
    expect(await verdeel(payload, u.beheer!, [stap('a6', 'A', 'B'), stap('a5', 'A', 'J14')])).toMatchObject({ ok: false, status: 400 })
    expect(await verdeel(payload, u.beheer!, [stap('a6', 'A', 'B'), stap('a5', 'B', 'A')])).toMatchObject({ ok: false, status: 409 })
    expect((await speler('a6')).team).toBe(id.A)
    expect(await verdeel(payload, u.beheer!, 'x')).toBeNull()
    expect(await verdeel(payload, u.beheer!, [{ speler: 'x' }])).toBeNull()
  })

  it('de coach ziet enkel zijn eigen kant, en bewaart in volgorde met kapitein', async () => {
    expect((await lees('coachA', id.m!, 'away')).s).toBe(403)
    expect((await lees('coachB', id.m!)).s).toBe(403)
    expect((await zet('coachB', id.m!, [id.a1!, id.a2!, id.a3!])).s).toBe(403)
    const r = await lees('coachA', id.m!)
    expect(r.j.players.find((x: { id: number }) => x.id === id.geen).selectability.level).toBe('block')
    expect(r.j.stand).toMatchObject({ home: false, away: false, scheidsrechter: false, klaar: false, magStarten: false })
    const s = await zet('coachA', id.m!, [id.a3!, id.a1!, id.a5!, id.a2!, id.a6!], { kapitein: id.a5 })
    expect(s.j).toMatchObject({ ok: true, bericht: 0, stand: { home: true, klaar: false } })
    const na = await lees('coachA', id.m!)
    expect(na.j.current.map((x: { player: number }) => x.player)).toEqual([id.a3, id.a1, id.a5, id.a2, id.a6])
    expect(na.j.kapitein).toBe(id.a5)
    expect((await zet('coachA', id.m!, [id.geen!, id.a1!, id.a2!])).s).toBe(400)
  })

  it('klaar: de ouders horen het één keer, en opnieuw als hun kind er toch niet bij is', async () => {
    expect((await zet('coachA', id.m!, [id.a3!, id.a1!, id.a5!, id.a2!], { confirmed: true })).j.bericht).toBe(2)
    expect((await zet('coachA', id.m!, [id.a3!, id.a1!, id.a5!, id.a2!], { confirmed: true })).j.bericht).toBe(0)
    expect((await zet('coachA', id.m!, [id.a3!, id.a2!, id.a5!, id.a4!], { confirmed: true })).j.bericht).toBe(1)
    expect(await titels('ouder')).toEqual([`👕 a1 ${S} speelt mee`, `a1 ${S} staat niet meer in de opstelling`])
    expect(await titels('ouder2')).toEqual([`👕 a2 ${S} speelt mee`])
    expect((await zet('coachA', id.m!, [id.a3!, id.a2!, id.a5!, id.a1!], { confirmed: true })).j.bericht).toBe(1)
    expect((await titels('ouder')).length).toBe(3)
  })

  it('verhuizen: vrij rugnummer, uit de vaste ploeg en uit de klare opstelling, één bericht per coach en ouder', async () => {
    await payload.update({ collection: 'teams', id: id.A!, data: { vasteOpstellingIds: [id.a1, id.a2, id.a3].join(',') }, overrideAccess: true })
    const r = await verdeel(payload, u.beheer!, [stap('a1', 'A', 'B'), stap('a6', 'A', 'B')])
    expect(r).toMatchObject({ ok: true, nieuwNummer: [{ naam: `a1 ${S}`, nr: 2 }] })
    expect(await speler('a1')).toMatchObject({ team: id.B, shirtNumber: 2 })
    expect(await speler('a6')).toMatchObject({ team: id.B, shirtNumber: 6 })
    expect((await payload.findByID({ collection: 'teams', id: id.A!, depth: 0, overrideAccess: true })).vasteOpstellingIds).toBe([id.a2, id.a3].join(','))
    const l = await lees('coachA', id.m!)
    expect(l.j.current.map((x: { player: number }) => x.player)).toEqual([id.a3, id.a2, id.a5])
    expect(l.j.confirmed).toBe(false)
    expect((await titels('coachA')).filter((t) => t.includes('je ploeg wijzigde'))).toHaveLength(1)
    expect((await titels('coachB')).filter((t) => t.includes('je ploeg wijzigde'))).toHaveLength(1)
    expect((await titels('ouder')).at(-1)).toBe(`👕 a1 ${S} speelt bij B ${S}`)
    // Uit een lagere ploeg mag de coach hem er wel terug bij zetten.
    expect(await zet('coachA', id.m!, [id.a3!, id.a2!, id.a5!, id.a1!])).toMatchObject({ s: 200 })
  })

  it('een coach kiezen: enkel de beheerder, enkel eigen accounts', async () => {
    expect(await zetCoach(payload, u.coachA!, id.B!, id.u_fan!, true)).toMatchObject({ ok: false, status: 403 })
    expect(await zetCoach(payload, u.beheer!, id.X!, id.u_fan!, true)).toMatchObject({ ok: false, status: 403 })
    expect(await zetCoach(payload, u.beheer!, id.B!, id.u_ander!, true)).toMatchObject({ ok: false, status: 404 })
    expect(await zetCoach(payload, u.beheer!, id.J14!, id.u_fan!, true)).toEqual({ ok: true })
    const fan = () => payload.findByID({ collection: 'users', id: id.u_fan!, depth: 0, overrideAccess: true })
    expect(await fan()).toMatchObject({ clubFuncties: ['coach'], functieTeams: [id.J14], roles: ['viewer'] })
    expect(await titels('fan')).toEqual([`👕 Je bent coach van J14 ${S}`])
    expect(await zetCoach(payload, u.beheer!, id.J14!, id.u_fan!, false)).toEqual({ ok: true })
    expect((await fan()).clubFuncties).toEqual([])
  })

  it('herinnering: één keer, enkel aan de coach zonder opstelling', async () => {
    const nu = Date.now()
    await zet('coachA', id.m!, [])
    const voor = (await titels('coachA')).length
    await opstellingHerinneringen(payload, nu)
    await opstellingHerinneringen(payload, nu)
    expect((await titels('coachA')).slice(voor)).toEqual(['📋 Maak je opstelling'])
    expect((await titels('coachB')).filter((t) => t.includes('opstelling'))).toEqual([])
  })

  describe('supportersmodus (de federatie doet niet mee)', () => {
    beforeAll(() => zetModus('supporters'))

    it('de coach mag een opstelling maken, ook zonder vergunningen; er komt geen herinnering', async () => {
      const r = await lees('coachA', id.m2!)
      // Kijken alleen maakt geen wedstrijdblad.
      expect((await payload.count({ collection: 'matchsheets', where: { match: { equals: id.m2 } }, overrideAccess: true })).totalDocs).toBe(0)
      expect(r.j.players.find((x: { id: number }) => x.id === id.geen).selectability).toEqual({ level: 'ok', reasons: ['Selecteerbaar.'] })
      expect(r.j.stand).toMatchObject({ supporters: true, klaar: true, magStarten: true })
      expect((await zet('coachA', id.m2!, [id.geen!, id.a5!, id.a2!, id.a3!, id.a4!], { confirmed: true, kapitein: id.a2 })).s).toBe(200)
      expect((await zet('ander', id.m2!, [id.a5!, id.a2!, id.a3!])).s).toBe(403)
      expect(await opstellingHerinneringen(payload, Date.now() + 7 * DAG)).toBe(0)
    })

    it('de wedstrijd start met de eerste vier; daarna kan er enkel nog iemand bij', async () => {
      await startMatch(payload, id.m2!, id.A!)
      const st = await buildMatchState(payload, id.m2!)
      expect(st?.lineup.home).toEqual([id.geen, id.a5, id.a2, id.a3])
      const rij = [id.geen!, id.a5!, id.a2!, id.a3!, id.a4!]
      expect((await zet('coachA', id.m2!, [id.a5!, id.geen!, id.a2!, id.a3!, id.a4!])).s).toBe(409)
      expect((await zet('coachA', id.m2!, rij.slice(0, 4))).s).toBe(409)
      expect((await zet('coachA', id.m2!, [...rij, id.a1!])).s).toBe(200)
      await payload.update({ collection: 'matches', id: id.m2!, data: { status: 'finished', finishedAt: new Date(Date.now() - 5 * DAG).toISOString() } as never, overrideAccess: true })
      expect(await zet('coachA', id.m2!, rij)).toMatchObject({ s: 409, j: { error: 'De wedstrijd is gespeeld.' } })
    })

    it('begon ze zonder opstelling, dan komt er geen meer bij', async () => {
      await startMatch(payload, id.m3!, id.A!)
      expect((await zet('coachA', id.m3!, [id.a5!, id.a2!, id.a3!])).s).toBe(409)
    })

    it('een opstelling alleen geeft geen boete voor een laat wedstrijdblad', async () => {
      const soort = await payload.create({ collection: 'boete-soorten', data: { naam: `Laat ${S}`, bedrag: 25, trigger: 'blad_te_laat', termijnDagen: 2, actief: true } as never, overrideAccess: true })
      const n = () => payload.count({ collection: 'boetes', where: { match: { equals: id.m2 } }, overrideAccess: true }).then((x) => x.totalDocs)
      await boeteVoorstellen(payload)
      expect(await n()).toBe(0)
      await zetModus('federatie')
      await boeteVoorstellen(payload)
      expect(await n()).toBe(1)
      await payload.delete({ collection: 'boete-soorten', id: soort.id, overrideAccess: true })
    })
  })
})
