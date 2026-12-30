// @vitest-environment node

import { PDFDocument } from 'pdf-lib'
import { getPayload, type Payload } from 'payload'
import { describe, it, beforeAll, expect } from 'vitest'

// Altijd de federatieflow, ook als een andere test de modus omzet (lib/score-mode.ts).
process.env.PLATFORM_OMGEVING = 'federatie-test'

import config from '@/payload.config'
import { POST as actie } from '@/app/api/match/[id]/action/route'
import { POST as afgelastenRoute } from '@/app/api/match/[id]/afgelasten/route'
import { POST as afgelastingRoute } from '@/app/api/federatie/afgelastingen/route'
import { buildMatchSheet, buildMatchState, buildTimeline, finishMatch, reopenMatch, substitute } from '@/lib/match-engine'
import { papierenUitslag, startSimpleMatch } from '@/lib/simple-match-engine'
import { deelnameVanSpeler } from '@/lib/speler-deelname'
import { buildMatchSheetPdfData } from '@/lib/submit'
import { magOpmerkingenZien, magTekenenVoor, ONDERTEKENAARS } from '@/lib/wedstrijdblad-toegang'
import { GET as blessureLijst, POST as blessureRoute } from '@/app/api/matchsheet/[matchId]/blessure/route'
import { POST as deelnameRoute } from '@/app/api/matchsheet/[matchId]/deelname/route'
import { GET as lineupGet, POST as lineupRoute } from '@/app/api/matchsheet/[matchId]/lineup/route'
import { POST as refereeRoute } from '@/app/api/matchsheet/[matchId]/referee/route'
import { POST as signRoute } from '@/app/api/matchsheet/[matchId]/sign/route'
import { POST as submitRoute } from '@/app/api/matchsheet/[matchId]/submit/route'
import { POST as ongevalRoute } from '@/app/api/ongeval/[id]/route'
import { POST as documentRoute } from '@/app/api/ongeval/[id]/document/route'
import { wieSpeelde } from '@/lib/deelname'
import { federatieStatistieken } from '@/lib/federatie-statistieken'

// De volledige wedstrijddag in de federatieflow, rol per rol, met echte logins:
// coach kiest selectie + kapitein → scheidsrechter keurt en geeft vrij (opstelling ligt dan vast) →
// aantekentafel start en scoort (ook met een speler uit een lagere ploeg) → blessure doorgegeven →
// einde → kapiteins (op het toestel van de scheidsrechter) en scheidsrechter tekenen af → vanzelf ingediend, met wie
// speelde uit het veld en de wissels. Daarna: het ongevalsdossier via het profiel, en een afgelasting met foto's.

let payload: Payload
const S = Date.now()
const ids = {
  clubA: 0, clubB: 0, teamA: 0, teamA2: 0, teamB: 0, match: 0, match2: 0, official: 0,
  spelersA: [] as number[], spelersB: [] as number[], geleend: 0, dames: 0, dame: 0,
}
const tok: Record<string, string> = {}
const PW = 'wedstrijddag-123'

const auth = (wie: string): Record<string, string> => ({ Authorization: `JWT ${tok[wie]}` })
const json = (url: string, wie: string, body: unknown) =>
  new Request(`http://localhost${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth(wie) }, body: JSON.stringify(body) })
const p = (id: number) => ({ params: Promise.resolve({ matchId: String(id), id: String(id) }) })

async function login(wie: string, data: Record<string, unknown>) {
  await payload.create({ collection: 'users', data: { email: `${wie}-${S}@test.be`, password: PW, ...data } as never, overrideAccess: true })
  const r = await payload.login({ collection: 'users', data: { email: `${wie}-${S}@test.be`, password: PW } })
  tok[wie] = String(r.token)
  return Number(r.user?.id)
}
async function pdf(): Promise<File> {
  const d = await PDFDocument.create()
  d.addPage()
  return new File([Buffer.from(await d.save())], 'x.pdf', { type: 'application/pdf' })
}
const png = () =>
  new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')], 'veld.png', { type: 'image/png' })
const speelde = async (m = ids.match) => wieSpeelde(payload, m, (await payload.find({ collection: 'matchsheets', where: { match: { equals: m } }, depth: 1, overrideAccess: true })).docs[0])
const blad = async () => (await payload.find({ collection: 'matchsheets', where: { match: { equals: ids.match } }, depth: 0, overrideAccess: true })).docs[0]

describe('wedstrijddag van selectie tot indienen', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // In een lege databank wordt de eerste gebruiker admin.
    await payload.create({ collection: 'users', data: { email: `eerste-wd-${S}@test.be`, password: PW }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    ids.clubA = await club('WD Thuis')
    ids.clubB = await club('WD Uit')
    const ploeg = async (n: string, c: number, reeks: string) =>
      Number((await payload.create({ collection: 'teams', data: { name: `${n} ${S}`, club: c, category: 'senioren', reeks: reeks as never }, overrideAccess: true })).id)
    ids.teamA = await ploeg('WD A1', ids.clubA, '1NAHB')
    ids.teamA2 = await ploeg('WD A2', ids.clubA, 'RHB')
    // Een damesploeg is geen lagere ploeg van de heren: haar speelsters staan niet in hun keuzelijst.
    ids.dames = await ploeg('WD Dames', ids.clubA, 'RDB')
    ids.teamB = await ploeg('WD B1', ids.clubB, '1NAHB')
    const speler = async (n: string, team: number, nr: number) =>
      Number(
        (
          await payload.create({
            collection: 'players',
            data: { name: `${n} ${S}`, team, shirtNumber: nr, vergunningsstatus: 'geldig', medischAttest: true, birthDate: '1999-05-05' },
            overrideAccess: true,
          })
        ).id,
      )
    for (let i = 1; i <= 5; i++) ids.spelersA.push(await speler(`Thuis${i}`, ids.teamA, i))
    for (let i = 1; i <= 5; i++) ids.spelersB.push(await speler(`Uit${i}`, ids.teamB, i))
    // Een speler uit de lagere ploeg van dezelfde club, met een rugnummer dat in A1 al bestaat.
    ids.geleend = await speler('Geleend', ids.teamA2, 3)
    ids.dame = await speler('Dame', ids.dames, 8)

    ids.official = Number((await payload.create({ collection: 'officials', data: { name: `Ref Eree ${S}`, type: 'scheidsrechter' } as never, overrideAccess: true })).id)
    const datum = new Date(Date.now() + 10 * 60_000).toISOString()
    ids.match = Number((await payload.create({ collection: 'matches', data: { homeTeam: ids.teamA, awayTeam: ids.teamB, reeks: '1NAHB', date: datum, status: 'scheduled', goalAreaDepth: 10 }, overrideAccess: true })).id)
    ids.match2 = Number((await payload.create({ collection: 'matches', data: { homeTeam: ids.teamB, awayTeam: ids.teamA, reeks: '1NAHB', date: datum, status: 'scheduled', goalAreaDepth: 10 }, overrideAccess: true })).id)
    for (const m of [ids.match, ids.match2]) {
      await payload.create({ collection: 'matchsheets', data: { match: m, assignedReferee: ids.official } as never, overrideAccess: true })
    }

    await login('coachA', { roles: ['club-lid'], club: ids.clubA, clubFuncties: ['coach'], functieTeams: [ids.teamA] })
    await login('coachB', { roles: ['club-lid'], club: ids.clubB, clubFuncties: ['coach'], functieTeams: [ids.teamB] })
    await login('tafel', { roles: ['club-medewerker'], club: ids.clubA })
    await login('ref', { roles: ['scheidsrechter'], official: ids.official, name: 'Ref Eree' })
    await login('fed', { roles: ['federatie'] })
    await login('speler', { roles: ['club-lid'], club: ids.clubB, player: ids.spelersB[1] })
    await login('vreemd', { roles: ['club-lid'], club: ids.clubB })
  }, 180_000)

  it('de coach zet de selectie van zijn ploeg (ook een speler uit een lagere ploeg) en duidt de kapitein aan', async () => {
    const rij = (id: number, nr: number) => ({ player: id, rugnummer: nr })
    const thuis = [...ids.spelersA.map((id, i) => rij(id, i + 1)), rij(ids.geleend, 13)]
    expect((await lineupRoute(json(`/x`, 'coachA', { side: 'home', players: thuis, kapitein: ids.spelersA[0] }), p(ids.match))).status).toBe(200)
    expect((await lineupRoute(json(`/x`, 'coachA', { side: 'home', players: [...thuis, rij(ids.dame, 8)] }), p(ids.match))).status).toBe(400)
    // Niet de ploeg van de tegenstander.
    expect((await lineupRoute(json(`/x`, 'coachA', { side: 'away', players: [] }), p(ids.match))).status).toBe(403)
    // De kapitein moet in de selectie staan.
    expect((await lineupRoute(json(`/x`, 'coachB', { side: 'away', players: ids.spelersB.map((id, i) => rij(id, i + 1)), kapitein: ids.spelersA[0] }), p(ids.match))).status).toBe(400)
    expect((await lineupRoute(json(`/x`, 'coachB', { side: 'away', players: ids.spelersB.map((id, i) => rij(id, i + 1)), kapitein: ids.spelersB[0] }), p(ids.match))).status).toBe(200)
    const m = await payload.findByID({ collection: 'matches', id: ids.match, depth: 0, overrideAccess: true })
    expect(m.homeCaptain).toBe(ids.spelersA[0])
  })

  it('de scheidsrechter geeft pas vrij na de keuring; daarna ligt de opstelling vast voor de coach', async () => {
    const code = String((await blad()).vrijgaveCode)
    const vrij = () => refereeRoute(json('/x', 'ref', { action: 'wedstrijdstart', akkoord: true, code }), p(ids.match))
    const zonderKeuring = await vrij()
    expect(zonderKeuring.status).toBe(409)
    expect(((await zonderKeuring.json()) as { error: string }).error).toContain('keuring')
    expect((await refereeRoute(json('/x', 'ref', { action: 'keuring', keuring: {}, bevestigd: true }), p(ids.match))).status).toBe(200)
    // Elke speler moet eerst door de scheidsrechter gecontroleerd zijn.
    const zonderControle = await vrij()
    expect(((await zonderControle.json()) as { error: string }).error).toContain('identiteit van')
    expect((await refereeRoute(json('/x', 'ref', { action: 'controle', side: 'home', alle: true }), p(ids.match))).status).toBe(200)
    expect((await refereeRoute(json('/x', 'ref', { action: 'controle', side: 'away', alle: true }), p(ids.match))).status).toBe(200)
    const ok = await vrij()
    expect(ok.status).toBe(200)
    expect(((await ok.json()) as { status: string }).status).toBe('wedstrijdklaar')
    // Op zijn eigen toestel is hij al ingelogd als de scheidsrechter van deze wedstrijd: dan zonder code. Een ander niet.
    const zonderCode = (wie: string, akkoord = true) => refereeRoute(json('/x', wie, { action: 'wedstrijdstart', akkoord }), p(ids.match))
    expect((await zonderCode('ref', false)).status).toBe(200)
    await login('ref3', { roles: ['scheidsrechter'], official: Number((await payload.create({ collection: 'officials', data: { name: `Ander Fluit ${S}`, type: 'scheidsrechter' } as never, overrideAccess: true })).id) })
    for (const wie of ['ref3', 'coachA', 'speler']) expect((await zonderCode(wie)).status, wie).toBe(403)
    expect(await (await zonderCode('ref')).json()).toMatchObject({ ok: true, naam: `Ref Eree ${S}`, status: 'wedstrijdklaar' })

    const laat = await lineupRoute(json('/x', 'coachA', { side: 'home', players: ids.spelersA.map((id, i) => ({ player: id, rugnummer: i + 1 })) }), p(ids.match))
    expect(laat.status).toBe(409)
    const get = await lineupGet(new Request('http://localhost/x?side=home', { headers: auth('coachA') }), p(ids.match))
    expect(((await get.json()) as { vergrendeld: string | null }).vergrendeld).toContain('scheidsrechter')
    // Wie volgens het reglement niet in orde is, zet ook de scheidsrechter niet op de lijst.
    const geschorst = Number(
      (
        await payload.create({
          collection: 'players',
          data: { name: `Zonder vergunning ${S}`, team: ids.teamA, shirtNumber: 40, vergunningsstatus: 'geen', birthDate: '1999-05-05' },
          overrideAccess: true,
        })
      ).id,
    )
    const metGeschorst = [...ids.spelersA.map((id, i) => ({ player: id, rugnummer: i + 1 })), { player: ids.geleend, rugnummer: 13 }, { player: geschorst, rugnummer: 40 }]
    expect((await lineupRoute(json('/x', 'ref', { side: 'home', players: metGeschorst }), p(ids.match))).status).toBe(400)
    // Een andere scheidsrechter (niet toegewezen) kan hier niets.
    await login('ref2', { roles: ['scheidsrechter'] })
    expect((await refereeRoute(json('/x', 'ref2', { action: 'forfait', uitslag: 'thuis' }), p(ids.match))).status).toBe(403)
  })

  it('de aantekentafel start; het blad gaat mee naar "bezig"; de geleende speler kan scoren', async () => {
    const start = await actie(json('/x', 'tafel', { action: 'simplestart' }), { params: Promise.resolve({ id: String(ids.match) }) })
    expect(start.status).toBe(200)
    expect((await blad()).status).toBe('bezig')
    const doel = await actie(json('/x', 'tafel', { action: 'simplegoal', side: 'home', points: 1, playerId: ids.geleend, shirtNumber: 13 }), {
      params: Promise.resolve({ id: String(ids.match) }),
    })
    expect(doel.status).toBe(200)
    // Aftekenen kan nog niet: de wedstrijd loopt.
    expect((await signRoute(json('/x', 'ref', { who: 'scheidsrechter', akkoord: true, handtekening: 'data:image/png;base64,AAAA' }), p(ids.match))).status).toBe(409)
  })

  it('wisselen: op het blad met het nummer van deze wedstrijd en de juiste klok; meteen terugdraaien wist hem', async () => {
    const doe = async (body: unknown) => {
      const r = await actie(json('/x', 'tafel', body), p(ids.match))
      return { s: r.status, j: await r.json() }
    }
    const wissels = async () => (await payload.find({ collection: 'match-events', where: { and: [{ match: { equals: ids.match } }, { type: { equals: 'substitution' } }] }, depth: 0, overrideAccess: true })).docs
    await doe({ action: 'clock', seconds: 300 })
    const begin = (await buildMatchState(payload, ids.match)).lineup.home
    const erin = begin.includes(ids.geleend) ? ids.spelersA.find((x) => !begin.includes(x))! : ids.geleend
    const na = begin.map((x, i) => (i === 3 ? erin : x))
    expect((await doe({ action: 'setlineup', side: 'home', playerIds: na })).j.lineup.home).toEqual(na)
    const [w] = await wissels()
    expect([w.half, Number(w.gameClock) >= 300 && Number(w.gameClock) < 330]).toEqual([1, true])
    // Vergist: terug binnen de 20 seconden.
    expect((await doe({ action: 'setlineup', side: 'home', playerIds: begin })).j.lineup.home).toEqual(begin)
    expect(await wissels()).toHaveLength(0)
    await doe({ action: 'setlineup', side: 'home', playerIds: na })
    // De geleende speler draagt 13 in deze wedstrijd (3 in zijn eigen ploeg): zo staat hij overal op het blad.
    const b = await buildMatchSheet(payload, ids.match)
    expect(b.goals.map((g) => g.shirtNumber)).toEqual([13])
    expect(b.substitutions).toHaveLength(1)
    expect(b.substitutions[0].wissel).toMatch(new RegExp(`^#\\d+ .+ → #\\d+ .+$`))
    expect(b.substitutions[0].wissel).not.toContain(`#3 Geleend`)
    expect((await buildTimeline(payload, ids.match)).find((t) => t.kind === 'goal')?.label).toContain('#13 Geleend')
    // Zolang de wedstrijd loopt, ligt nog niet vast wie speelde.
    expect((await speelde()).bekend).toBe(false)
  })

  it('de coach geeft een blessure door: op het blad, aangifte klaar, speler verwittigd', async () => {
    const r = await blessureRoute(json('/x', 'coachB', { side: 'away', playerId: ids.spelersB[1], omschrijving: 'Verzwikte enkel bij de landing' }), p(ids.match))
    expect(r.status).toBe(200)
    const a = await payload.findByID({ collection: 'accidents', id: ((await r.json()) as { id: number }).id, depth: 0, overrideAccess: true })
    expect(a.club).toBe(ids.clubB)
    expect(a.status).toBe('gemeld')
    expect(String(a.moment)).toContain('1e helft')
    expect(String((await blad()).opmerkingen)).toContain('Verzwikte enkel')
    // Wie ziet het letsel? De scheidsrechter van dienst en de ploeg zelf; niet een andere scheidsrechter, niet de
    // tegenstander, niet zomaar een ingelogde gebruiker (die in de supportersmodus wel mag aantekenen).
    const ziet = async (wie: string) => ((await (await blessureLijst(new Request('http://localhost/x', { headers: auth(wie) }), p(ids.match))).json()) as { blessures?: unknown[] }).blessures?.length
    expect(await Promise.all(['ref', 'coachB', 'fed'].map(ziet))).toEqual([1, 1, 1])
    expect(await Promise.all(['ref2', 'coachA', 'vreemd'].map(ziet))).toEqual([0, 0, 0])
    const leest = async (wie: string) => {
      const { user } = await payload.auth({ headers: new Headers(auth(wie)) })
      return payload.find({ collection: 'accidents', where: { id: { equals: a.id } }, depth: 0, user, overrideAccess: false }).then((x) => x.totalDocs, () => 0)
    }
    expect(await Promise.all(['ref', 'fed', 'speler'].map(leest))).toEqual([1, 1, 1])
    expect(await Promise.all(['ref2', 'coachA', 'vreemd', 'tafel'].map(leest))).toEqual([0, 0, 0, 0])
    const ref2 = (await payload.auth({ headers: new Headers(auth('ref2')) })).user
    await expect(payload.update({ collection: 'accidents', id: a.id, data: { opmerkingen: 'x' }, user: ref2, overrideAccess: false })).rejects.toThrow()
    // Ook niet via de opmerkingen op het blad: de pagina en de pdf (magOpmerkingenZien) en rechtstreeks.
    const alsWie = async (wie: string) => (await payload.auth({ headers: new Headers(auth(wie)) })).user
    const opBlad = async (wie: string) => magOpmerkingenZien(payload, await alsWie(wie), ids.match)
    expect(await Promise.all(['ref', 'fed', 'coachA', 'coachB', 'tafel', 'speler'].map(opBlad))).toEqual([true, true, true, true, true, true])
    expect(await Promise.all(['ref2', 'vreemd'].map(opBlad))).toEqual([false, false])
    expect(await magOpmerkingenZien(payload, null, ids.match)).toBe(false)
    const rechtstreeks = async (wie: string) => (await payload.find({ collection: 'matchsheets', where: { match: { equals: ids.match } }, depth: 0, user: await alsWie(wie), overrideAccess: false })).docs[0]?.opmerkingen
    expect(await rechtstreeks('ref')).toContain('Verzwikte enkel')
    expect(await rechtstreeks('ref2')).toBeUndefined()
    // Een coach meldt niet voor de andere ploeg.
    expect((await blessureRoute(json('/x', 'coachB', { side: 'home', playerId: ids.spelersA[0], omschrijving: 'x' }), p(ids.match))).status).toBe(403)
  })

  it('na het einde tekenen de kapiteins (op het toestel van de scheidsrechter) en de scheidsrechter af; dan indienen', async () => {
    expect((await actie(json('/x', 'tafel', { action: 'finish' }), { params: Promise.resolve({ id: String(ids.match) }) })).status).toBe(200)
    expect((await blad()).status).toBe('af_te_tekenen')

    const teken = (wie: string, who: string) => signRoute(json('/x', wie, { who, akkoord: true, handtekening: 'data:image/png;base64,AAAA' }), p(ids.match))
    const thuis = await teken('ref', 'kapiteinThuis')
    expect(thuis.status).toBe(200)
    // De naam van de kapitein uit de opstelling, niet die van de scheidsrechter.
    expect(((await thuis.json()) as { naam: string }).naam).toBe(`Thuis1 ${S}`)
    expect((await teken('ref', 'kapiteinThuis')).status).toBe(409)
    expect((await teken('coachA', 'kapiteinUit')).status).toBe(403)
    expect((await teken('coachB', 'kapiteinUit')).status).toBe(200)
    // Elk scherm toont enkel de handtekeningen die daar gezet kunnen worden.
    const mag = async (wie: string) => magTekenenVoor(payload, (await payload.auth({ headers: new Headers(auth(wie)) })).user, await payload.findByID({ collection: 'matches', id: ids.match, depth: 1, overrideAccess: true }), await blad())
    expect(await Promise.all(['ref', 'fed', 'coachA', 'coachB', 'ref2', 'vreemd'].map(mag))).toEqual([[...ONDERTEKENAARS], [...ONDERTEKENAARS], ['kapiteinThuis'], ['kapiteinUit'], [], []])
    expect(await magTekenenVoor(payload, null, { id: ids.match }, {})).toEqual([])

    // Te vroeg afgesloten: de wedstrijd gaat weer open, en wie al tekende, tekent opnieuw voor de juiste stand.
    expect((await actie(json('/x', 'tafel', { action: 'reopen' }), p(ids.match))).status).toBe(200)
    expect([(await blad()).status, (await blad()).kapiteinThuis?.akkoord, (await blad()).kapiteinUit?.handtekening ?? null]).toEqual(['bezig', false, null])
    expect((await actie(json('/x', 'tafel', { action: 'finish' }), p(ids.match))).status).toBe(200)
    expect((await blad()).status).toBe('af_te_tekenen')
    for (const w of ['kapiteinThuis', 'kapiteinUit']) expect((await teken('ref', w)).status).toBe(200)

    // Officials (1e nationale) invullen.
    await refereeRoute(
      json('/x', 'ref', {
        action: 'officials',
        officials: {
          aantekenaar: 'Anna Aantekenaar', tijdopnemer: 'Tom Tijd', grensrechterThuis: 'Gert Grens', grensrechterUit: 'Guy Grens',
          terreinafgevaardigde: 'Toon Terrein', coachThuis: 'Coen Coach', coachUit: 'Cas Coach',
        },
      }),
      p(ids.match),
    )
    const zonderRef = await submitRoute(json('/x', 'ref', {}), p(ids.match))
    expect(((await zonderRef.json()) as { error: string }).error).toContain('scheidsrechter moet eerst aftekenen')
    expect((await teken('ref', 'scheidsrechter')).status).toBe(200)
    // Zijn handtekening bevestigt meteen de eindstand.
    expect((await blad()).wedstrijdeinde).toMatchObject({ akkoord: true, naam: expect.stringContaining('Ref Eree') })
    // Niemand moest zeggen wie speelde: dat volgt uit het veld en de wissel, en staat nu vast op het blad.
    expect((await blad()).status).toBe('ingediend')
    const gespeeld = (rijen: unknown) => (rijen as { player: number; deelgenomen?: boolean }[]).filter((x) => x.deelgenomen).map((x) => x.player).sort()
    expect(gespeeld((await blad()).homeLineup)).toEqual([...ids.spelersA.slice(0, 4), ids.geleend].sort())
    expect(gespeeld((await blad()).awayLineup)).toEqual(ids.spelersB.slice(0, 4).sort())
    expect((await blad()).homeLineup).toHaveLength(6)
    expect((await deelnameVanSpeler(payload, ids.spelersA[4])).gespeeld).toBe(0)
    expect((await deelnameVanSpeler(payload, ids.geleend)).gespeeld).toBe(1)
    // Daarna ligt ook de uitslag vast, voor iedereen.
    for (const wie of ['tafel', 'ref', 'fed']) for (const action of ['reopen', 'reset']) expect((await actie(json('/x', wie, { action }), p(ids.match))).status, `${wie} ${action}`).toBe(409)
    expect((await payload.findByID({ collection: 'matches', id: ids.match, depth: 0, overrideAccess: true })).status).toBe('finished')
  })

  it('wie speelde: uit het veld en de wissels, verbeterd door de scheidsrechter, en aan te duiden na papier', async () => {
    const maak = async () => {
      const m = Number((await payload.create({ collection: 'matches', data: { homeTeam: ids.teamA, awayTeam: ids.teamB, reeks: '1NAHB', date: new Date(Date.now() - 60_000).toISOString(), status: 'scheduled', goalAreaDepth: 10 }, overrideAccess: true })).id)
      const rij = (l: number[]) => l.map((player, i) => ({ player, rugnummer: i + 1 }))
      await payload.create({ collection: 'matchsheets', data: { match: m, assignedReferee: ids.official, homeLineup: rij(ids.spelersA), awayLineup: rij(ids.spelersB) } as never, overrideAccess: true })
      await startSimpleMatch(payload, m)
      return m
    }
    const [A, B] = [ids.spelersA, ids.spelersB]
    const m = await maak()
    // Ook een wissel in het veldschema komt op het blad.
    await substitute(payload, m, 'home', A[0], A[4])
    expect((await buildMatchSheet(payload, m)).substitutions.map((w) => w.wissel)).toEqual([`#1 Thuis1 ${S} → #5 Thuis5 ${S}`])
    await finishMatch(payload, m)
    // Thuis speelde iedereen; uit werd niet gewisseld, dus enkel het veld.
    expect(await speelde(m)).toEqual({ home: A, away: B.slice(0, 4), bekend: true })
    expect((await buildMatchSheetPdfData(payload, m))?.awayLineup.map((x) => x.deelgenomen)).toEqual([true, true, true, true, false])
    // Afgeleid, niet bewaard: heropenen en verder spelen geeft vanzelf een ander antwoord.
    await reopenMatch(payload, m)
    await substitute(payload, m, 'away', B[0], B[4])
    await finishMatch(payload, m)
    expect((await speelde(m)).away).toEqual(B)
    // De tafel vergat iets: de lijst van de scheidsrechter geldt.
    expect((await deelnameRoute(json('/x', 'coachA', { home: A, away: B }), p(m))).status).toBe(403)
    expect((await deelnameRoute(json('/x', 'ref', { home: A.slice(1), away: B.slice(0, 4) }), p(m))).status).toBe(200)
    expect(await speelde(m)).toEqual({ home: A.slice(1), away: B.slice(0, 4), bekend: true })

    // Halverwege op papier verder: het systeem kan niet weten wie er nog inviel.
    const papier = await maak()
    await papierenUitslag(payload, papier, 12, 9)
    expect((await speelde(papier)).bekend).toBe(false)
    expect((await deelnameRoute(json('/x', 'ref', { home: A, away: B }), p(papier))).status).toBe(200)
    expect((await speelde(papier)).bekend).toBe(true)
  })

  it('de speler laadt aangifte en getuigschrift op via zijn profiel en dient in; de federatie handelt af', async () => {
    const a = (await payload.find({ collection: 'accidents', where: { match: { equals: ids.match } }, depth: 0, overrideAccess: true })).docs[0]
    const id = Number(a.id)
    const op = (wie: string, soort: string, f: File) => {
      const fd = new FormData()
      fd.set('soort', soort)
      fd.set('bestand', f)
      return documentRoute(new Request('http://localhost/x', { method: 'POST', headers: auth(wie), body: fd }), p(id))
    }
    expect((await op('vreemd', 'aangifte', await pdf())).status).toBe(403)
    expect((await ongevalRoute(json('/x', 'speler', { actie: 'indienen' }), p(id))).status).toBe(400)
    expect((await op('speler', 'aangifte', await pdf())).status).toBe(200)
    expect((await op('speler', 'getuigschrift', png())).status).toBe(200)
    expect((await ongevalRoute(json('/x', 'speler', { actie: 'indienen' }), p(id))).status).toBe(200)
    expect((await ongevalRoute(json('/x', 'speler', { actie: 'afhandelen' }), p(id))).status).toBe(403)
    expect((await ongevalRoute(json('/x', 'fed', { actie: 'afhandelen' }), p(id))).status).toBe(200)
    expect((await payload.findByID({ collection: 'accidents', id, depth: 0, overrideAccess: true })).status).toBe('afgehandeld')

    const st = await federatieStatistieken(payload)
    expect(st.ongevallen.totaal).toBeGreaterThanOrEqual(1)
    expect(st.clubs.find((c) => c.id === ids.clubB)?.ongevallen).toBe(1)
  })

  it("afgelasting: de scheidsrechter met foto's, de wedstrijd start niet, de federatie herplant", async () => {
    const fd = (fotos: File[]) => {
      const f = new FormData()
      f.set('reden', 'terrein')
      f.set('toelichting', 'Plassen op het hele veld')
      for (const x of fotos) f.append('fotos', x)
      return new Request('http://localhost/x', { method: 'POST', headers: auth('ref'), body: f })
    }
    const ctx = { params: Promise.resolve({ id: String(ids.match2) }) }
    expect((await afgelastenRoute(fd([]), ctx)).status).toBe(400)
    const r = await afgelastenRoute(fd([png()]), ctx)
    expect(r.status).toBe(200)
    const afId = ((await r.json()) as { id: number }).id
    expect((await payload.findByID({ collection: 'matches', id: ids.match2, depth: 0, overrideAccess: true })).afgelast).toBe(true)
    expect((await payload.count({ collection: 'afgelasting-fotos', where: { afgelasting: { equals: afId } }, overrideAccess: true })).totalDocs).toBe(1)

    const start = await actie(json('/x', 'fed', { action: 'simplestart' }), ctx)
    expect(start.status).toBe(409)
    expect(((await start.json()) as { error: string }).error).toContain('afgelast')

    const nieuw = new Date(Date.now() + 7 * 86_400_000).toISOString()
    expect((await afgelastingRoute(json('/x', 'fed', { actie: 'herplannen', id: afId, datum: nieuw }))).status).toBe(200)
    const m = await payload.findByID({ collection: 'matches', id: ids.match2, depth: 0, overrideAccess: true })
    expect(m.afgelast).toBe(false)
    expect(new Date(String(m.date)).toISOString()).toBe(nieuw)
  })
})
