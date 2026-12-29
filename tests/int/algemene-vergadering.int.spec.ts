// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

process.env.PLATFORM_OMGEVING = 'federatie-test'

import config from '@/payload.config'
import { GET as registerRoute } from '@/app/api/algemene-vergadering/register/route'
import { GET as leesRoute, POST as route } from '@/app/api/algemene-vergadering/route'
import { type AvActie, avActie, type AvBeeld, avMaken, laadAv } from '@/lib/algemene-vergadering-server'
import { dateStrBE, shiftDateStr } from '@/lib/datetime'
import { laadOrganen } from '@/lib/organen-server'

// Een hele algemene vergadering met echte logins: voorbereiden, oproepen, volmacht, aan de deur, stemmen (open, geheim,
// statuten), sluiten, mandaten, boete en de tweede vergadering. Vier clubs en één bestuurder, dus vijf stemmen.

let payload: Payload
const S = Date.now()
const PW = 'vergadering-123'
const tok: Record<string, string> = {}
const usr: Record<string, { id: number; roles: string[]; club?: number }> = {}
const club: Record<string, number> = {}
let id = 0
const dag = shiftDateStr(dateStrBE(), 20)
const OP_DE_DAG = new Date(`${dag}T19:00:00Z`)

async function login(n: string, data: Record<string, unknown>) {
  const u = await payload.create({ collection: 'users', data: { email: `av-${n}-${S}@test.be`, password: PW, name: `${n} ${S}`, ...data } as never, overrideAccess: true })
  usr[n] = { id: Number(u.id), roles: (data.roles as string[]) ?? [], club: data.club as number }
  tok[n] = String((await payload.login({ collection: 'users', data: { email: `av-${n}-${S}@test.be`, password: PW } })).token)
}
const kop = (n?: string): Record<string, string> => ({ 'Content-Type': 'application/json', ...(n ? { Authorization: `JWT ${tok[n]}` } : {}) })
const post = async (body: Record<string, unknown>, n?: string) => {
  const res = await route(new Request('http://localhost/api', { method: 'POST', headers: kop(n), body: JSON.stringify({ id, ...body }) }))
  return { status: res.status, j: (await res.json()) as { id?: number; error?: string; av?: AvBeeld } }
}
const doe = (n: string, actie: AvActie, v: Record<string, unknown> = {}) => avActie(payload, usr[n]!, id, actie, v, OP_DE_DAG)
const zie = (n: string) => laadAv(payload, usr[n], id)
const c = (n: string) => `c${club[n]}`
const puntId = async (t: string) => (await zie('fed'))!.punten.find((p) => p.t === t)!.id

describe('algemene vergadering', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'users', data: { email: `av-eerste-${S}@test.be`, password: PW }, overrideAccess: true })
    for (const n of ['A', 'B', 'C', 'D']) {
      club[n] = Number((await payload.create({ collection: 'clubs', data: { name: `AV ${n} ${S}` } as never, overrideAccess: true })).id)
      await payload.create({ collection: 'teams', data: { name: `AV ploeg ${n} ${S}`, club: club[n], reeks: 'LH', category: 'senioren' } as never, overrideAccess: true })
      await login(n.toLowerCase(), { roles: ['club-beheerder'], club: club[n] })
    }
    await login('fed', { roles: ['federatie'] })
    await login('best', {})
    await login('lid', { club: club.A })
    const al = (await payload.find({ collection: 'organen', limit: 60, overrideAccess: true })).docs
    for (const o of al) await payload.delete({ collection: 'organen', id: o.id, overrideAccess: true })
    await payload.create({ collection: 'organen', data: { code: 'bestuur', naam: 'Bestuursorgaan', kort: 'Bestuur', leden: [{ n: `Bes Tuur ${S}`, f: 'voorzitter', u: usr.best!.id, s: 2023 }], publiek: true }, overrideAccess: true })
  }, 120_000)

  it('zet de actieve clubs en wie een mandaat heeft vanzelf op de lijst', async () => {
    expect((await avMaken(payload, usr.a, { dag, uur: '20:00' })).ok).toBe(false)
    const r = await post({ actie: 'maak', dag, uur: '20:00', plaats: 'Koersel' }, 'fed')
    id = r.j.id!
    const av = (await zie('fed'))!
    // Andere testen kunnen clubs achterlaten: hou enkel die van deze test over.
    for (const l of av.leden.filter((x) => !x.n.includes(String(S)))) await doe('fed', 'lidweg', { lid: l.k })
    expect((await zie('fed'))!.leden.map((l) => l.n).sort()).toEqual([...['A', 'B', 'C', 'D'].map((n) => `AV ${n} ${S}`), `Bes Tuur ${S}`].sort())
    expect(await zie('a')).toBeNull()
  })

  it('stelt de agenda op en roept minstens vijftien dagen vooraf op', async () => {
    await post({ actie: 'punt', inhoud: { t: 'Verkiezing', soort: 'personen', orgaan: 'bestuur', plaatsen: 1, kandidaten: [{ n: `Bes Tuur ${S}` }, { n: 'Nieuw Kandidaat' }] } }, 'fed')
    await post({ actie: 'punt', inhoud: { t: 'Statuten wijzigen', soort: 'statuten' } }, 'fed')
    expect((await post({ actie: 'oproepen' }, 'a')).status).toBe(404)
    expect((await avActie(payload, usr.fed!, id, 'oproepen', {}, new Date(OP_DE_DAG.getTime() - 14 * 86_400_000))).ok).toBe(false)
    expect((await post({ actie: 'oproepen' }, 'fed')).j.av?.status).toBe('opgeroepen')
    const m = await payload.find({ collection: 'meldingen', where: { user: { in: [usr.a!.id, usr.best!.id, usr.lid!.id] } }, depth: 0, overrideAccess: true })
    expect(m.docs.map((x) => Number(typeof x.user === 'object' ? x.user.id : x.user)).sort()).toEqual([usr.a!.id, usr.best!.id].sort())
  })

  it('is enkel voor de federatie en wie een stem heeft', async () => {
    expect((await zie('a'))?.eigen).toEqual([c('A')])
    expect((await zie('best'))?.eigen).toHaveLength(1)
    expect(await zie('lid')).toBeNull()
    expect((await leesRoute(new Request(`http://localhost/x?id=${id}`, { headers: kop('lid') }))).status).toBe(404)
    expect((await leesRoute(new Request(`http://localhost/x?id=${id}`))).status).toBe(401)
    expect((await registerRoute(new Request(`http://localhost/x?id=${id}`, { headers: kop('lid') }))).status).toBe(404)
    expect((await post({ actie: 'punt', inhoud: { t: 'Extra', soort: 'gewoon' } }, 'a')).status).toBe(403)
  })

  it('laat een club een volmacht geven, hoogstens één per persoon', async () => {
    expect((await post({ actie: 'volmacht', lid: c('B'), aan: c('A') }, 'a')).status).toBe(403)
    expect((await post({ actie: 'volmacht', lid: c('B'), aan: c('A') }, 'b')).status).toBe(200)
    expect((await post({ actie: 'volmacht', lid: c('C'), aan: c('A') }, 'c')).status).toBe(409)
    expect((await post({ actie: 'komt', lid: c('C'), antwoord: 'ja' }, 'c')).j.av?.leden.find((l) => l.k === c('C'))?.komt).toBe('ja')
  })

  it('start pas op de dag zelf en telt wie er is', async () => {
    expect((await post({ actie: 'starten' }, 'fed')).status).toBe(409)
    expect(await doe('fed', 'starten')).toEqual({ ok: true })
    expect((await doe('a', 'aanwezig', { lid: c('A') })).ok).toBe(false)
    await doe('fed', 'aanwezig', { lid: c('A') })
    expect((await zie('fed'))!.zaal).toEqual({ totaal: 5, stemmen: 2, tweede: false })
    expect((await zie('fed'))!.quorum).toBe(false)
    await doe('fed', 'aanwezig', { lid: c('C') })
    expect((await zie('fed'))!.quorum).toBe(true)
  })

  it('stemt open: ook voor wie een volmacht gaf, één keer, zonder tussenstand', async () => {
    const p = await puntId('Rekeningen goedkeuren')
    expect(await doe('fed', 'stemopen', { punt: p })).toEqual({ ok: true })
    expect((await zie('a'))!.stemVoor).toEqual([c('A'), c('B')])
    expect((await doe('b', 'stem', { punt: p, lid: c('B'), keuze: 'tegen' })).ok).toBe(false) // B is er niet, A heeft de volmacht
    expect((await doe('a', 'stem', { punt: p, lid: c('C'), keuze: 'tegen' })).ok).toBe(false)
    expect(await doe('a', 'stem', { punt: p, lid: c('A'), keuze: 'voor' })).toEqual({ ok: true })
    expect((await doe('a', 'stem', { punt: p, lid: c('A'), keuze: 'tegen' })).ok).toBe(false)
    const tussen = (await zie('fed'))!.punten.find((x) => x.id === p)!
    expect(tussen).toMatchObject({ gestemd: 1, telling: null, wie: null, uitslag: null })
    expect((await doe('fed', 'aanwezig', { lid: c('D') })).ok).toBe(false)
    // Tegelijk stemmen: niets gaat verloren.
    await Promise.all([doe('a', 'stem', { punt: p, lid: c('B'), keuze: 'voor' }), doe('c', 'stem', { punt: p, lid: c('C'), keuze: 'tegen' })])
    await doe('fed', 'stemdicht', { punt: p })
    expect((await zie('c'))!.punten.find((x) => x.id === p)).toMatchObject({ telling: { voor: 2, tegen: 1 }, zin: 'Aangenomen (2 voor, 1 tegen, 0 onthouding)', wie: { [c('A')]: 'voor', [c('B')]: 'voor', [c('C')]: 'tegen' } })
    expect((await doe('c', 'stem', { punt: p, lid: c('C'), keuze: 'voor' })).ok).toBe(false)
  })

  it('laat de voorzitter beslissen bij gelijke stemmen', async () => {
    const p = await puntId('Begroting goedkeuren')
    expect((await doe('fed', 'stemdicht', { punt: p, hand: { voor: 3, tegen: 1 } })).ok).toBe(false)
    expect((await doe('fed', 'stemdicht', { punt: p, hand: { voor: 1, tegen: 1, onthouding: 1 } })).ok).toBe(true)
    expect((await zie('fed'))!.punten.find((x) => x.id === p)!.uitslag!.aangenomen).toBeNull()
    expect((await doe('fed', 'sluiten')).ok).toBe(false)
    await doe('fed', 'voorzitter', { punt: p, keuze: 'voor' })
    expect((await zie('fed'))!.punten.find((x) => x.id === p)!.zin).toContain('stem van de voorzitter')
  })

  it('stemt geheim over personen: nergens staat wie wat koos', async () => {
    const p = await puntId('Verkiezing')
    const k = (await zie('fed'))!.punten.find((x) => x.id === p)!.kandidaten
    await doe('fed', 'stemopen', { punt: p })
    await doe('a', 'stem', { punt: p, lid: c('A'), keuze: [k[1]!.id] })
    await doe('a', 'stem', { punt: p, lid: c('B'), keuze: [k[1]!.id] })
    expect((await doe('c', 'stem', { punt: p, lid: c('C'), keuze: [k[0]!.id, k[1]!.id] })).ok).toBe(false)
    await doe('c', 'stem', { punt: p, lid: c('C'), keuze: [k[0]!.id] })
    await doe('fed', 'stemdicht', { punt: p })
    const rij = await payload.findByID({ collection: 'algemene-vergaderingen', id, depth: 0, overrideAccess: true })
    expect((rij.stemmen as Record<string, unknown>)[p]).toEqual({ gestemd: [c('A'), c('B'), c('C')].sort(), telling: { [k[1]!.id]: 2, [k[0]!.id]: 1, bulletins: 3 }, zaal: { totaal: 5, stemmen: 3, tweede: false } })
    expect((await zie('fed'))!.punten.find((x) => x.id === p)).toMatchObject({ geheim: true, wie: null, zin: 'Verkozen: Nieuw Kandidaat' })
  })

  it('maakt een besluit niet ongeldig als er later iemand vertrekt, en vraagt twee derde voor de statuten', async () => {
    await doe('fed', 'aanwezig', { lid: c('C'), aan: false })
    const av = (await zie('fed'))!
    expect(av.quorum).toBe(false)
    expect(av.punten.find((x) => x.t === 'Rekeningen goedkeuren')!.uitslag!.aangenomen).toBe(true)
    await doe('fed', 'aanwezig', { lid: c('C') })
    const p = await puntId('Statuten wijzigen')
    await doe('fed', 'stemdicht', { punt: p, hand: { voor: 3 } })
    expect((await zie('fed'))!.punten.find((x) => x.id === p)!.uitslag).toMatchObject({ quorum: false, aangenomen: false })
  })

  it('sluit af: het mandaat staat in het comité, het register is klaar, de boete gaat naar wie er niet was', async () => {
    expect(await doe('fed', 'sluiten')).toEqual({ ok: true })
    const bestuur = (await laadOrganen(payload)).find((o) => o.code === 'bestuur')!
    expect(bestuur.leden.find((l) => l.n === 'Nieuw Kandidaat')).toMatchObject({ s: Number(dag.slice(0, 4)) })
    expect(bestuur.leden.find((l) => l.n.startsWith('Bes Tuur'))).toMatchObject({ s: 2023 })
    const pdf = await registerRoute(new Request(`http://localhost/x?id=${id}`, { headers: kop('a') }))
    expect([pdf.status, pdf.headers.get('Content-Type')]).toEqual([200, 'application/pdf'])
    expect((await doe('fed', 'punt', { inhoud: { t: 'Nog iets', soort: 'gewoon' } })).ok).toBe(false)
    expect((await doe('fed', 'boetes', { bedrag: '50' })).ok).toBe(true)
    expect((await doe('fed', 'boetes', { bedrag: '50' })).ok).toBe(false)
    const b = await payload.find({ collection: 'boetes', where: { club: { in: Object.values(club) } }, depth: 0, overrideAccess: true })
    expect(b.docs.map((x) => Number(x.club))).toEqual([club.D])
  })

  it('plant een tweede vergadering die ongeacht de opkomst over de statuten beslist', async () => {
    expect((await avMaken(payload, usr.fed, { na: id, dag: shiftDateStr(dag, 10), uur: '20:00', plaats: 'Koersel' })).ok).toBe(false)
    const r = await avMaken(payload, usr.fed, { na: id, dag: shiftDateStr(dag, 16), uur: '20:00', plaats: 'Koersel' })
    id = (r as { id: number }).id
    const later = new Date(OP_DE_DAG.getTime() + 16 * 86_400_000)
    const d = (actie: AvActie, v: Record<string, unknown> = {}) => avActie(payload, usr.fed!, id, actie, v, later)
    for (const l of (await zie('fed'))!.leden.filter((x) => !x.n.includes(String(S)) && x.n !== 'Nieuw Kandidaat')) await doe('fed', 'lidweg', { lid: l.k })
    await avActie(payload, usr.fed!, id, 'oproepen', {}, OP_DE_DAG)
    await d('starten')
    await d('aanwezig', { lid: c('A') })
    await d('aanwezig', { lid: c('C') })
    const p = await puntId('Statuten wijzigen')
    expect((await zie('fed'))!.punten).toHaveLength(1)
    await d('stemdicht', { punt: p, hand: { voor: 2 } })
    expect((await zie('fed'))!.punten[0]!.uitslag).toMatchObject({ quorum: true, aangenomen: true })
  })
})
