// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

process.env.PLATFORM_OMGEVING = 'federatie-test'

import config from '@/payload.config'
import { GET as pdfRoute } from '@/app/api/tucht/[id]/pdf/route'
import { GET as zoekRoute, POST as route } from '@/app/api/tucht/route'
import { dateStrBE, shiftDateStr, zaterdagVan } from '@/lib/datetime'
import { buildRoster } from '@/lib/matchsheet-data'
import { tuchtActie, tuchtOpenen, tuchtRonde, zaakBeeld, zakenLijst } from '@/lib/tucht-server'

// Van de rode kaart op het blad tot een definitieve beslissing, met echte logins: zaak → uitnodiging → zitting →
// schorsing die de opstelling blokkeert → beroep dat ze opschort → bevestigd. En wie het niet mag zien, ziet niets.

let payload: Payload
const S = Date.now()
const PW = 'tucht-123456'
const DAG = 86_400_000
const tok: Record<string, string> = {}
const wie: Record<string, { id: number; roles: string[]; club?: number; player?: number }> = {}
const ids = { A: 0, B: 0, tA: 0, tB: 0, speler: 0, maat: 0, zaak: 0, m: [] as number[] }
const zat = (n: number) => shiftDateStr(zaterdagVan(dateStrBE()), 7 * n)

async function login(n: string, data: Record<string, unknown>) {
  const u = await payload.create({ collection: 'users', data: { email: `tz-${n}-${S}@test.be`, password: PW, ...data } as never, overrideAccess: true })
  wie[n] = { id: Number(u.id), roles: (data.roles as string[]) ?? [], club: data.club as number, player: data.player as number }
  tok[n] = String((await payload.login({ collection: 'users', data: { email: `tz-${n}-${S}@test.be`, password: PW } })).token)
}
const kop = (n?: string): Record<string, string> => ({ 'Content-Type': 'application/json', ...(n ? { Authorization: `JWT ${tok[n]}` } : {}) })
const post = async (body: Record<string, unknown>, n?: string) => {
  const res = await route(new Request('http://localhost/api/tucht', { method: 'POST', headers: kop(n), body: JSON.stringify(body) }))
  return { status: res.status, j: (await res.json()) as { id?: number; error?: string; zaak?: NonNullable<Awaited<ReturnType<typeof zaakBeeld>>> } }
}
/** Hetzelfde als de route, maar op een later moment: de termijnen zijn dagen. */
const later = (n: string, actie: Parameters<typeof tuchtActie>[3], v: Record<string, unknown>, nu: Date) => tuchtActie(payload, wie[n] as never, ids.zaak, actie, v, nu)
const reden = async (match: number, side: 'home' | 'away' = 'home', speler = ids.speler) => {
  const r = (await buildRoster(payload, match, side))!.players.find((p) => Number(p.id) === speler)!
  return r.selectability.reasons.find((x) => /geschorst|uitgesloten/i.test(x)) ?? null
}

describe('tucht', () => {
  // De instelling is van alle tests samen: na afloop staat ze weer zoals ervoor.
  let vorige: { scoreMode?: unknown }
  afterAll(() => payload.updateGlobal({ slug: 'settings', data: { scoreMode: vorige.scoreMode ?? null } as never, overrideAccess: true }))
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    vorige = (await payload.findGlobal({ slug: 'settings', depth: 0 })) as typeof vorige
    await payload.updateGlobal({ slug: 'settings', data: { scoreMode: 'federatie' } as never, overrideAccess: true }).catch(() => null)
    await payload.create({ collection: 'users', data: { email: `tz-eerste-${S}@test.be`, password: PW }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `TZ ${n} ${S}` } as never, overrideAccess: true })).id)
    const ploeg = async (c: number) => Number((await payload.create({ collection: 'teams', data: { name: `TZ ploeg ${c} ${S}`, club: c, reeks: 'LH', category: 'senioren' } as never, overrideAccess: true })).id)
    ids.A = await club('A')
    ids.B = await club('B')
    ids.tA = await ploeg(ids.A)
    ids.tB = await ploeg(ids.B)
    const speler = async (naam: string, nr: number, geb: string) => Number((await payload.create({ collection: 'players', data: { team: ids.tA, shirtNumber: nr, name: naam, birthDate: geb, vergunningsstatus: 'geldig', registratieStatus: 'goedgekeurd', medischAttest: true } as never, overrideAccess: true })).id)
    ids.speler = await speler(`Tim Tucht${S}`, 7, '1999-04-04')
    ids.maat = await speler(`Maat Tucht${S}`, 8, '1998-04-04')
    // De wedstrijd van de feiten, een tweede in hetzelfde weekend, en vijf speeldagen daarna.
    const match = async (dag: string, uur: string) => Number((await payload.create({ collection: 'matches', data: { homeTeam: ids.tA, awayTeam: ids.tB, date: new Date(`${dag}T${uur}:00Z`).toISOString(), status: 'scheduled', reeks: 'LH' } as never, overrideAccess: true })).id)
    ids.m = [await match(zat(0), '13:00'), await match(shiftDateStr(zat(0), 1), '13:00')]
    for (const n of [2, 3, 4, 5, 6]) ids.m.push(await match(zat(n), '13:00'))
    await payload.create({ collection: 'matchsheets', data: { match: ids.m[0], uitsluitingen: [{ side: 'thuis', player: ids.speler, naam: `Tim Tucht${S}`, reden: 'Slaan', speeltijd: '31', score: '12-9' }] } as never, overrideAccess: true })
    await login('fed', { roles: ['federatie'] })
    await login('fedA', { roles: ['federatie'], club: ids.A })
    await login('a', { roles: ['club-beheerder'], club: ids.A })
    await login('b', { roles: ['club-beheerder'], club: ids.B })
    await login('lid', { club: ids.A, player: ids.speler })
    await login('maat', { club: ids.A, player: ids.maat })
  }, 120_000)

  it('opent één zaak per uitsluiting en verwittigt speler, club en federatie', async () => {
    expect(await tuchtOpenen(payload, ids.m[0]!)).toBe(1)
    expect(await tuchtOpenen(payload, ids.m[0]!)).toBe(0)
    const z = (await payload.find({ collection: 'tuchtzaken', where: { speler: { equals: ids.speler } }, depth: 0, overrideAccess: true })).docs
    expect(z).toHaveLength(1)
    ids.zaak = Number(z[0]!.id)
    expect(z[0]!.feiten).toContain('Slaan')
    for (const n of ['fed', 'a', 'lid']) {
      const m = await payload.find({ collection: 'meldingen', where: { user: { equals: wie[n]!.id } }, depth: 0, overrideAccess: true })
      expect(m.docs.some((d) => String(d.url).endsWith(`/tucht/${ids.zaak}`)), n).toBe(true)
    }
  })

  it('laat wie uitgesloten werd niet meer spelen in hetzelfde weekend, zonder beslissing', async () => {
    expect(await reden(ids.m[1]!)).toMatch(/dit weekend al uitgesloten/i)
    expect(await reden(ids.m[2]!)).toBeNull()
    expect(await reden(ids.m[1]!, 'home', ids.maat)).toBeNull()
  })

  it('toont de zaak enkel aan de betrokkene, zijn club en de federatie', async () => {
    const zien = async (n: string) => (await zaakBeeld(payload, wie[n], ids.zaak))?.rol ?? null
    expect([await zien('fed'), await zien('lid'), await zien('a'), await zien('b'), await zien('maat')]).toEqual(['fed', 'zelf', 'club', null, null])
    expect(await zaakBeeld(payload, null, ids.zaak)).toBeNull()
    expect((await zakenLijst(payload, wie.b as never, false)).length).toBe(0)
    expect((await zakenLijst(payload, wie.b as never, true)).length).toBe(0)
    expect((await zakenLijst(payload, wie.lid as never, false)).map((x) => x.id)).toEqual([ids.zaak])
    for (const n of ['b', 'maat']) expect((await post({ actie: 'verweer', id: ids.zaak, tekst: 'Dat klopt niet' }, n)).status).toBe(404)
    expect((await post({ actie: 'verweer', id: ids.zaak, tekst: 'Dat klopt niet' })).status).toBe(401)
    expect((await pdfRoute(new Request(`http://localhost/x?soort=uitnodiging`, { headers: kop('b') }), { params: Promise.resolve({ id: String(ids.zaak) }) })).status).toBe(404)
    expect((await zoekRoute(new Request('http://localhost/api/tucht?q=tim', { headers: kop('a') }))).status).toBe(403)
    // Ook niet via de gewone API van Payload.
    const los = await payload.find({ collection: 'tuchtzaken', user: { ...wie.b, collection: 'users' } as never, overrideAccess: false }).then((r) => r.totalDocs).catch(() => 0)
    expect(los).toBe(0)
  })

  it('neemt het verweer op, en laat een club niet uitnodigen of beslissen', async () => {
    const r = await post({ actie: 'verweer', id: ids.zaak, tekst: 'Ik werd eerst geduwd.' }, 'lid')
    expect(r.j.zaak?.verweer.map((v) => v.tekst)).toEqual(['Ik werd eerst geduwd.'])
    expect((await post({ actie: 'uitnodigen', id: ids.zaak, op: new Date(Date.now() + 20 * DAG).toISOString(), plaats: 'Koersel' }, 'a')).status).toBe(403)
    expect((await post({ actie: 'beslissen', id: ids.zaak, sanctie: 'geen', motivering: 'Valt wel mee hoor.' }, 'a')).status).toBe(403)
    expect((await post({ actie: 'verweer', id: ids.zaak, tekst: 'Namens hem' }, 'fed')).status).toBe(403)
  })

  it('nodigt minstens vijf werkdagen vooraf uit en beslist pas na de zitting', async () => {
    expect((await post({ actie: 'uitnodigen', id: ids.zaak, op: new Date(Date.now() + 3 * DAG).toISOString(), plaats: 'Zaal Koersel' }, 'fed')).status).toBe(400)
    const op = new Date(Date.now() + 12 * DAG)
    expect((await post({ actie: 'uitnodigen', id: ids.zaak, op: op.toISOString(), plaats: 'Zaal Koersel' }, 'fed')).j.zaak?.fase).toBe('zitting')
    const pdf = await pdfRoute(new Request('http://localhost/x?ronde=0&soort=uitnodiging', { headers: kop('lid') }), { params: Promise.resolve({ id: String(ids.zaak) }) })
    expect([pdf.status, pdf.headers.get('Content-Type')]).toEqual([200, 'application/pdf'])
    expect((await post({ actie: 'verschenen', id: ids.zaak, antwoord: 'ja' }, 'fed')).status).toBe(409)
    expect((await post({ actie: 'beslissen', id: ids.zaak, sanctie: 'blaam', motivering: 'Zonder hem te horen.' }, 'fed')).status).toBe(409)
    expect(await later('fed', 'verschenen', { antwoord: 'ja' }, new Date(op.getTime() + 3_600_000))).toEqual({ ok: true })
  })

  it('laat iemand van een betrokken club niet beslissen', async () => {
    const nu = new Date(Date.now() + 13 * DAG)
    expect(await later('fedA', 'beslissen', { sanctie: 'verwittiging', motivering: 'Onze eigen speler.' }, nu)).toMatchObject({ ok: false, status: 403 })
  })

  it('blokkeert de opstelling zolang de schorsing loopt, en niet langer', async () => {
    // Beslist op de dag voor de eerste speeldag erna: twee speeldagen.
    const nu = new Date(`${shiftDateStr(zat(3), -2)}T18:00:00Z`)
    expect(await later('fed', 'beslissen', { sanctie: 'schorsing', schorsing: { soort: 'speeldagen', aantal: 2 }, motivering: 'Bewust geslagen, geen verleden.' }, nu)).toEqual({ ok: true })
    // m[2]=zat2 (voor de beslissing), m[3]=zat3, m[4]=zat4 gemist, m[5]=zat5 weer speelgerechtigd.
    expect([await reden(ids.m[2]!), await reden(ids.m[3]!), await reden(ids.m[4]!), await reden(ids.m[5]!)]).toEqual([null, 'Geschorst: nog 2 speeldagen.', 'Geschorst: nog 1 speeldag.', null])
    expect(await reden(ids.m[3]!, 'home', ids.maat)).toBeNull()
    expect((await zaakBeeld(payload, wie.lid, ids.zaak, nu))?.mist).toEqual([zat(3), zat(4)])
  })

  it('schort de schorsing op tijdens het beroep, en laat ze na bevestiging verder lopen', async () => {
    const beslist = new Date(`${shiftDateStr(zat(3), -2)}T18:00:00Z`)
    expect(await later('b', 'beroep', { reden: 'Wij willen hem langer weg.' }, beslist)).toMatchObject({ ok: false, status: 404 })
    expect(await later('lid', 'beroep', { reden: 'Te streng voor een eerste keer.' }, new Date(beslist.getTime() + 20 * DAG))).toMatchObject({ ok: false, status: 409 })
    expect(await later('lid', 'beroep', { reden: 'Te streng voor een eerste keer.' }, new Date(beslist.getTime() + 3_600_000))).toEqual({ ok: true })
    expect(await reden(ids.m[3]!)).toBeNull()
    expect((await zaakBeeld(payload, wie.lid, ids.zaak))?.opgeschort).toBe(true)
    const zit = new Date(`${shiftDateStr(zat(4), 3)}T18:00:00Z`)
    expect(await later('fed', 'uitnodigen', { op: zit.toISOString(), plaats: 'Zaal Koersel' }, beslist)).toEqual({ ok: true })
    expect(await later('fed', 'verschenen', { antwoord: 'ja' }, zit)).toEqual({ ok: true })
    expect(await later('fed', 'beslissen', { uitkomst: 'bevestigd', motivering: 'De eerste beslissing klopt.' }, zit)).toEqual({ ok: true })
    expect([await reden(ids.m[4]!), await reden(ids.m[5]!), await reden(ids.m[6]!)]).toEqual([null, 'Geschorst: nog 2 speeldagen.', 'Geschorst: nog 1 speeldag.'])
  })

  it('sluit de zaak pas als de straf uitgezeten is', async () => {
    const na = (dag: string) => new Date(`${dag}T06:00:00Z`)
    await tuchtRonde(payload, na(shiftDateStr(zat(6), -1)))
    expect((await zaakBeeld(payload, wie.fed, ids.zaak))?.status).toBe('beslist')
    await tuchtRonde(payload, na(shiftDateStr(zat(8), 1)))
    expect((await zaakBeeld(payload, wie.fed, ids.zaak))?.status).toBe('gesloten')
  })

  it('opent een zaak op naam, met een boete die bij de club terechtkomt', async () => {
    expect((await post({ actie: 'openen', naam: 'Trainer X', club: ids.B, feiten: 'Riep de scheidsrechter uit.' }, 'a')).status).toBe(403)
    const r = await post({ actie: 'openen', naam: 'Trainer X', club: ids.B, feiten: 'Riep de scheidsrechter uit.' }, 'fed')
    ids.zaak = r.j.id!
    expect((await zaakBeeld(payload, wie.b, ids.zaak))?.rol).toBe('club')
    const op = new Date(Date.now() + 12 * DAG)
    expect(await later('fed', 'uitnodigen', { op: op.toISOString(), plaats: 'Zaal Koersel' }, new Date())).toEqual({ ok: true })
    expect(await later('fed', 'verschenen', { antwoord: 'ja' }, new Date(op.getTime() + 3_600_000))).toEqual({ ok: true })
    expect(await later('fed', 'beslissen', { sanctie: 'boete', bedrag: 75, motivering: 'Onbetamelijk gedrag.' }, new Date(op.getTime() + 7_200_000))).toEqual({ ok: true })
    const b = await payload.find({ collection: 'boetes', where: { club: { equals: ids.B } }, depth: 0, overrideAccess: true })
    expect(b.docs.map((x) => x.bedrag)).toEqual([75])
  })
})
