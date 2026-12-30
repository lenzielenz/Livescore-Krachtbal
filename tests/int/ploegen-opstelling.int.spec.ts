// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET as lineupGet, POST as lineupPost } from '@/app/api/matchsheet/[matchId]/lineup/route'
import { GET as officialsGet } from '@/app/api/matchsheet/[matchId]/officials/route'
import { POST as refereePost } from '@/app/api/matchsheet/[matchId]/referee/route'
import { POST as nummerPost } from '@/app/api/matchsheet/[matchId]/rugnummer/route'
import { boeteVoorstellen } from '@/lib/boetes'
import { buildMatchSheet, buildMatchState, setCaptain, startMatch } from '@/lib/match-engine'
import { opstellingHerinneringen } from '@/lib/opstelling'
import { laadVerdeling, verdeel, zetCoach } from '@/lib/ploegen-verdelen-server'
import { hoortBijKant, toegelatenSpelers } from '@/lib/wedstrijd-selectie'
import { spelersVan } from '@/lib/wie-komt'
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
const roep = async (route: typeof nummerPost, wie: string, m: number, body: object) => {
  const r = await route(new Request('http://localhost/api', { method: 'POST', headers: { Authorization: `JWT ${tok[wie]}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), p(m))
  return { s: r.status, j: await r.json() }
}
const nummer = (wie: string, m: number, wieSpeler: number, rugnummer: unknown) => roep(nummerPost, wie, m, { side: 'home', player: wieSpeler, rugnummer })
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
    await user('fluit', { roles: ['scheidsrechter'] })
    await user('fed', { roles: ['federatie'] })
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
    // Wie volgens het reglement niet mag spelen, komt er bij niemand op, ook niet bij de federatie.
    expect(await zet('fed', id.m!, [id.geen!, id.a1!, id.a2!])).toMatchObject({ s: 400, j: { error: expect.stringContaining('mag niet spelen') } })
  })

  it('tenue vergeten: een ander rugnummer, enkel op dit blad', async () => {
    expect(await nummer('coachA', id.m!, id.a1!, 17)).toEqual({ s: 200, j: { ok: true, rugnummer: 17 } })
    expect((await lees('coachA', id.m!)).j.current.find((x: { player: number }) => x.player === id.a1).rugnummer).toBe(17)
    expect((await speler('a1')).shirtNumber).toBe(1)
    expect(await nummer('coachA', id.m!, id.a3!, 17)).toMatchObject({ s: 409, j: { error: `Nummer 17 is al van a1 ${S}.` } })
    for (const n of [0, -1, 2.5, 'x', 1000]) expect((await nummer('coachA', id.m!, id.a1!, n)).s, String(n)).toBe(400)
    expect((await nummer('coachA', id.m!, id.a4!, 40)).s).toBe(404)
    for (const wie of ['coachB', 'fan', 'ander']) expect((await nummer(wie, id.m!, id.a1!, 18)).s, wie).toBe(wie === 'ander' ? 200 : 403)
  })

  it('de scheidsrechter bevestigt de identiteit per speler, ook als hij snel tikt', async () => {
    const tik = (wie: string, body: object) => roep(refereePost as typeof nummerPost, wie, id.m!, { action: 'controle', side: 'home', ...body })
    expect((await tik('coachA', { playerId: id.a1 })).s).toBe(403)
    await Promise.all([id.a3, id.a1, id.a5].map((x) => tik('fluit', { playerId: x })))
    expect((await tik('fluit', { playerId: id.a5, ok: false })).j.gecontroleerd).toEqual([id.a3, id.a1])
    // Vrijgeven kan pas als iedereen zijn bewijs toonde.
    expect((await roep(refereePost as typeof nummerPost, 'fed', id.m!, { action: 'wedstrijdstart', akkoord: true })).j.error).toContain('identiteit van 3 spelers')
    // Wijzigt de coach zijn opstelling, dan blijft wie al getoond had bevestigd.
    await zet('coachA', id.m!, [id.a3!, id.a1!, id.a4!])
    expect((await tik('fluit', { playerId: id.a4 })).j.gecontroleerd).toEqual([id.a3, id.a1, id.a4])
  })

  it('officials: de namen van de club, wie het al deed eerst, en de coach staat klaar', async () => {
    const vraag = async (wie: string) => {
      const r = await officialsGet(new Request('http://localhost/api', { headers: { Authorization: `JWT ${tok[wie]}` } }), p(id.m!))
      return { s: r.status, j: await r.json() }
    }
    expect((await vraag('coachA')).s).toBe(403)
    await payload.update({ collection: 'users', id: id.u_coachA!, data: { name: 'Carl Coach' }, overrideAccess: true })
    await payload.create({ collection: 'matchsheets', data: { match: id.m2, status: 'concept', officials: { aantekenaar: 'Mia Moeder', tijdopnemer: 'Tom' } } as never, overrideAccess: true })
    const { s, j } = await vraag('fluit')
    expect(s).toBe(200)
    expect(j.home).toMatchObject({ coach: 'Carl Coach', vaak: { Aantekenaar: ['Mia Moeder'], Coach: ['Carl Coach'] } })
    expect(j.home.namen).toEqual(expect.arrayContaining([`a1 ${S}`, 'Carl Coach', 'Mia Moeder']))
    expect(j.home.namen).not.toContain(`jong ${S}`) // te jong om official te zijn
    expect(j.home.namen).not.toContain(`x1 ${S}`) // van de andere club
    expect(j.away.namen).toContain(`x1 ${S}`)
    await payload.delete({ collection: 'matchsheets', where: { match: { equals: id.m2 } }, overrideAccess: true })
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
    expect((await titels('ouder')).at(-1)).toBe(`👕 a1 ${S} speelt bij Regionale Heren B`)
    // Uit een lagere ploeg mag de coach hem er wel terug bij zetten.
    expect(await zet('coachA', id.m!, [id.a3!, id.a2!, id.a5!, id.a1!])).toMatchObject({ s: 200 })
  })

  it('de poule: nog te verdelen, telt nergens bij een ploeg mee, en gaat vandaar naar een ploeg', async () => {
    const voor = (await titels('ouder2')).length
    expect(await verdeel(payload, u.beheer!, [{ speler: id.a2, van: id.A, naar: 'poule' }])).toEqual({ ok: true, nieuwNummer: [] })
    expect(await speler('a2')).toMatchObject({ indeling: 'poule', team: id.A })
    // Een tussenstap van de club: niemand krijgt er een bericht van. De coach ziet hem niet meer bij zijn ploeg.
    expect((await titels('ouder2')).length).toBe(voor)
    expect((await laadVerdeling(payload, u.beheer!))?.spelers.find((s) => s.id === id.a2)?.plek).toBe('poule')
    expect((await laadVerdeling(payload, u.coachA!))?.spelers.map((s) => s.id)).not.toContain(id.a2)
    expect((await spelersVan(payload, [id.A!])).map((s) => s.id)).not.toContain(id.a2)
    expect((await lees('coachA', id.m!)).j.current.map((x: { player: number }) => x.player)).not.toContain(id.a2)
    // Een wedstrijd moet altijd kunnen: hij staat nog wel in de keuzelijst van de coach.
    expect((await lees('coachA', id.m!)).j.players.find((x: { id: number }) => x.id === id.a2)).toMatchObject({ vult: 'poule' })
    // Intussen al verplaatst door iemand anders, of door wie het niet mag.
    expect(await verdeel(payload, u.beheer!, [stap('a2', 'A', 'B')])).toMatchObject({ ok: false, status: 409 })
    for (const wie of ['coachA', 'ander', 'jeugd']) expect(await verdeel(payload, u[wie]!, [{ speler: id.a2, van: 'poule', naar: id.A }]), wie).toMatchObject({ ok: false })
    expect(await verdeel(payload, u.beheer!, [{ speler: id.a2, van: 'poule', naar: id.J14 }])).toMatchObject({ ok: false, status: 400 })
    expect(await verdeel(payload, u.beheer!, [{ speler: id.a2, van: 'poule', naar: id.A }])).toMatchObject({ ok: true })
    expect(await speler('a2')).toMatchObject({ indeling: 'ploeg', team: id.A, shirtNumber: 2 })
  })

  it('een vlinder vult overal aan: bij elke ploeg te kiezen, met vastspelen vanaf de laagste', async () => {
    expect(await verdeel(payload, u.beheer!, [{ speler: id.a4, van: id.A, naar: 'vlinder' }, { speler: id.jong, van: id.J16, naar: 'vlinder' }])).toMatchObject({ ok: true })
    expect(await speler('a4')).toMatchObject({ indeling: 'vlinder', team: id.B })
    expect(await speler('jong')).toMatchObject({ indeling: 'vlinder', team: id.J16 })
    // De coach van A ziet hem als vlinder, en de jeugdvlinder niet.
    expect((await laadVerdeling(payload, u.coachA!))?.spelers.filter((s) => s.plek === 'vlinder').map((s) => s.id)).toEqual([id.a4])
    const l = (await lees('coachA', id.m!)).j.players
    expect(l.find((x: { id: number }) => x.id === id.a4)).toMatchObject({ vult: 'vlinder' })
    expect(l.map((x: { id: number }) => x.id)).not.toContain(id.jong)
    expect(await zet('coachA', id.m!, [id.a3!, id.a5!, id.a4!], { kapitein: id.a4 })).toMatchObject({ s: 200 })
    expect((await lees('coachA', id.m!)).j.kapitein).toBe(id.a4)
    // Zijn eigen ploeg is een andere: de wedstrijd blijft gewoon te wijzigen.
    await setCaptain(payload, id.m!, 'home', id.a4!)
    await payload.update({ collection: 'matches', id: id.m!, data: { goalAreaDepth: 10 } as never, overrideAccess: true })
    // Op het veld zonder wedstrijdblad: hij hoort bij beide ploegen van zijn club, en niet bij de tegenstander.
    const wie = await speler('a4')
    expect(await Promise.all([hoortBijKant(payload, id.m3!, 'home', id.A!, wie), hoortBijKant(payload, id.m3!, 'home', id.B!, wie), hoortBijKant(payload, id.m3!, 'away', id.X!, wie), hoortBijKant(payload, id.m3!, 'home', id.A!, await speler('b1'))])).toEqual([true, true, false, false])
    expect(await toegelatenSpelers(payload, id.m3!, 'home', id.A!)).toMatchObject({ extra: [id.a4] })
    expect((await verdeel(payload, u.beheer!, [{ speler: id.a4, van: 'vlinder', naar: id.A }, { speler: id.jong, van: 'vlinder', naar: id.J16 }]))?.ok).toBe(true)
  })

  it('verdwijnt een ploeg, dan blijven wie in de poule zit en de vlinders lid van de club', async () => {
    const weg = await payload.create({ collection: 'teams', data: { name: `Weg ${S}`, club: id.club, category: 'senioren', reeks: 'RHC' } as never, overrideAccess: true })
    const v = await payload.create({ collection: 'players', data: { name: `vrij ${S}`, team: weg.id, indeling: 'vlinder', shirtNumber: 1 } as never, overrideAccess: true })
    await payload.delete({ collection: 'teams', id: weg.id, overrideAccess: true })
    const na = await payload.findByID({ collection: 'players', id: v.id, depth: 1, overrideAccess: true })
    expect((na.team as { club?: unknown }).club).toBe(id.club)
    await payload.delete({ collection: 'players', id: v.id, overrideAccess: true })
  })

  it('een coach kiezen: enkel de beheerder, enkel eigen accounts', async () => {
    expect(await zetCoach(payload, u.coachA!, id.B!, id.u_fan!, true)).toMatchObject({ ok: false, status: 403 })
    expect(await zetCoach(payload, u.beheer!, id.X!, id.u_fan!, true)).toMatchObject({ ok: false, status: 403 })
    expect(await zetCoach(payload, u.beheer!, id.B!, id.u_ander!, true)).toMatchObject({ ok: false, status: 404 })
    expect(await zetCoach(payload, u.beheer!, id.J14!, id.u_fan!, true)).toEqual({ ok: true })
    const fan = () => payload.findByID({ collection: 'users', id: id.u_fan!, depth: 0, overrideAccess: true })
    expect(await fan()).toMatchObject({ clubFuncties: ['coach'], functieTeams: [id.J14], roles: ['club-lid'] })
    expect(await titels('fan')).toEqual(['👕 Je bent coach van U14 Jongens'])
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
      // Tijdens de wedstrijd: het nummer wijzigt op het blad, en blijft staan als de coach daarna nog iemand toevoegt. Een
      // supporter die aantekent, komt er niet aan.
      expect((await nummer('fan', id.m2!, id.a5!, 77)).s).toBe(403)
      expect((await nummer('coachA', id.m2!, id.a5!, 77)).s).toBe(200)
      expect((await zet('coachA', id.m2!, [id.a5!, id.geen!, id.a2!, id.a3!, id.a4!])).s).toBe(409)
      expect((await zet('coachA', id.m2!, rij.slice(0, 4))).s).toBe(409)
      expect((await zet('coachA', id.m2!, [...rij, id.a1!])).s).toBe(200)
      expect((await buildMatchSheet(payload, id.m2!)).rosters.home).toContainEqual({ shirtNumber: 77, name: `a5 ${S}` })
      await payload.update({ collection: 'matches', id: id.m2!, data: { status: 'finished', finishedAt: new Date(Date.now() - 5 * DAG).toISOString() } as never, overrideAccess: true })
      expect(await zet('coachA', id.m2!, rij)).toMatchObject({ s: 409, j: { error: 'De wedstrijd is gespeeld.' } })
      expect((await nummer('coachA', id.m2!, id.a5!, 78)).s).toBe(409)
      expect((await nummer('fed', id.m2!, id.a5!, 78)).s).toBe(200)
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
