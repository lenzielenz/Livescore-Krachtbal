// @vitest-environment node

import fs from 'fs/promises'
import path from 'path'

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { GET as documentRoute } from '@/app/api/documenten/[id]/route'
import { POST as documentenRoute } from '@/app/api/documenten/route'
import { POST as comitesRoute } from '@/app/api/federatie/comites/route'
import { GET as pdfRoute } from '@/app/api/vergaderingen/pdf/route'
import { POST } from '@/app/api/vergaderingen/route'
import { persoonlijkeBijzakenWissen } from '@/lib/account-opruimen'
import { documentenBijwerken, documentenOvernemen, laadDocumenten } from '@/lib/documenten-server'
import { resolveMediaDir } from '@/lib/media-dir'
import { kijkerVan, laadOrganen } from '@/lib/organen-server'
import { seasonFromDate } from '@/lib/seasons'
import { mijnVergaderingen, type Verg } from '@/lib/vergaderingen-server'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const kop = (als: string | null) => (als ? { authorization: als } : {}) as Record<string, string>
const json = (als: string | null, body: unknown) => new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...kop(als) }, body: JSON.stringify(body) })
const doe = async (als: string | null, body: unknown) => {
  const r = await POST(json(als, body))
  return { status: r.status, ...((await r.json()) as { verg?: Verg | null; error?: string }) }
}
const pdf = async (als: string | null, id: number) => (await pdfRoute(new Request(`http://localhost/api?id=${id}`, { headers: kop(als) }))).status
const open = (als: string | null, id: number | string) => documentRoute(new Request('http://localhost/api', { headers: kop(als) }), { params: Promise.resolve({ id: String(id) }) })
const zie = async (als: string | null) => laadDocumenten(payload, await kijkerVan(payload, als ? wie.users[als] : null))
const laad = async (als: string, naam: string, inhoud: string, v: Record<string, string>) => {
  const f = new FormData()
  for (const [k, x] of Object.entries(v)) f.set(k, x)
  f.set('bestand', new File([inhoud], naam))
  return (await documentenRoute(new Request('http://localhost/api', { method: 'POST', headers: kop(als), body: f }))).status
}
const post = async (route: (r: Request) => Promise<Response>, als: string, body: unknown) => {
  const r = await route(json(als, body))
  return { status: r.status, ...((await r.json()) as { error?: string }) }
}
const meldingen = async (n: string) => (await payload.find({ collection: 'meldingen', where: { user: { equals: wie.users[n]!.id } }, limit: 50, overrideAccess: true })).docs.map((m) => m.titel)

describe('vergaderingen, comités en documenten', () => {
  let clubA = 0
  let v: Verg
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const collection of ['organen', 'vergaderingen', 'documenten'] as const) await payload.delete({ collection, where: { id: { exists: true } }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    clubA = await club('A')
    const clubB = await club('B')
    const ploeg = await payload.create({ collection: 'teams', data: { name: `A1 ${S}`, club: clubA, category: 'senioren' } as never, overrideAccess: true })
    const speler = await payload.create({ collection: 'players', data: { name: 'Speler', team: ploeg.id, shirtNumber: 4, birthDate: '2000-05-05' } as never, overrideAccess: true })
    for (const [n, rol, c, p] of [['fed', 'federatie', null, null], ['baas', 'club-beheerder', clubA, null], ['hulp', 'club-medewerker', clubA, null], ['ander', 'club-beheerder', clubB, null], ['speler', 'viewer', clubA, speler.id], ['fan', 'viewer', clubA, null], ['nsc', 'viewer', null, null]] as const) {
      const u = await payload.create({ collection: 'users', data: { email: `${n}-${S}@verg.be`, password: 'geheim123', name: n, roles: [rol] as never, club: c, player: p as never }, overrideAccess: true })
      wie.users[n] = { id: Number(u.id), email: u.email, roles: [rol], club: c, player: p } as never
    }
  }, 90_000)

  it('de federatie zet iemand in een comité; die hoort er dan bij', async () => {
    const b = { actie: 'bewaar', code: 'nsc', naam: 'Nationaal Sportcomité', leden: [{ n: 'An', f: 'Voorzitter' }, { n: 'Nora', f: 'Lid', mail: `NSC-${S}@verg.be` }] }
    expect((await post(comitesRoute, 'baas', b)).status).toBe(403)
    expect((await post(comitesRoute, 'fed', { ...b, leden: [{ n: 'X', mail: 'niemand@nergens.be' }] })).error).toContain('niemand@nergens.be')
    expect((await post(comitesRoute, 'fed', b)).status).toBe(200)
    expect((await laadOrganen(payload)).find((o) => o.code === 'nsc')!.leden).toEqual([{ n: 'An', f: 'Voorzitter', u: null }, { n: 'Nora', f: 'Lid', u: wie.users.nsc!.id }])
    expect(await meldingen('nsc')).toEqual(['Je zit nu in Nationaal Sportcomité'])
    // Nog eens bewaren meldt niet opnieuw.
    await post(comitesRoute, 'fed', b)
    expect(await meldingen('nsc')).toHaveLength(1)
    expect((await kijkerVan(payload, wie.users.nsc)).organen).toEqual(['nsc'])
  })

  it('maken: enkel voor je eigen club of comité, met de namen al ingevuld', async () => {
    const b = { actie: 'maak', dag: '2026-12-01', uur: '20:00', plaats: 'Brugge' }
    expect((await doe(null, { ...b, van: 'nsc' })).status).toBe(401)
    expect((await doe('baas', { ...b, van: 'nsc' })).status).toBe(403)
    expect((await doe('nsc', { ...b, van: 'weer' })).status).toBe(403)
    expect((await doe('fan', { ...b, van: 'club' })).status).toBe(400)
    expect((await doe('fed', { ...b, van: 'nsc', uur: '25:00' })).status).toBe(400)
    v = (await doe('nsc', { ...b, van: 'nsc' })).verg!
    expect(v).toMatchObject({ wie: 'Nationaal Sportcomité', dag: '2026-12-01', uur: '20:00', status: 'open', zicht: 'intern', vanClub: false })
    expect(v.datum).toBe('2026-12-01T19:00:00.000Z')
    expect(v.aanwezig.map((a) => a.n)).toEqual(['An', 'Nora'])
    expect(v.punten.map((p) => p.t)).toEqual(['Vorig verslag', 'Open taken', 'Varia'])
    for (const n of ['baas', 'speler']) expect((await doe(n, { id: v.id, actie: 'punt', t: 'x' })).status).toBe(404)
  })

  it('samen schrijven: tegelijk op verschillende punten gaat niets verloren', async () => {
    const [a, b] = v.punten
    await Promise.all([
      doe('nsc', { id: v.id, actie: 'punt', punt: a!.id, v: 'Goedgekeurd.' }),
      doe('fed', { id: v.id, actie: 'punt', punt: b!.id, v: 'Niets open.' }),
      doe('fed', { id: v.id, actie: 'punt', t: 'Beker' }),
      doe('nsc', { id: v.id, actie: 'aanwezig', naam: 'An', s: 'ja' }),
      doe('fed', { id: v.id, actie: 'aanwezig', naam: 'Gast', s: 'verontschuldigd' }),
    ])
    v = (await doe('nsc', { id: v.id, actie: 'aanwezig', naam: 'Nora', s: 'ja' })).verg!
    expect(v.punten.map((p) => [p.t, p.v])).toEqual([['Vorig verslag', 'Goedgekeurd.'], ['Open taken', 'Niets open.'], ['Beker', ''], ['Varia', '']])
    expect(v.aanwezig).toEqual([{ n: 'An', u: null, s: 'ja' }, { n: 'Nora', u: wie.users.nsc!.id, s: 'ja' }, { n: 'Gast', u: null, s: 'verontschuldigd' }])
  })

  it('een taak komt bij de juiste persoon, en blijft openstaan tot ze klaar is', async () => {
    const beker = v.punten.find((p) => p.t === 'Beker')!
    v = (await doe('fed', { id: v.id, actie: 'actie', punt: beker.id, taak: { id: 'taak1', t: 'Zaal zoeken', u: wie.users.nsc!.id, tegen: '2026-12-20' } })).verg!
    expect(v.punten[2]!.acties).toEqual([{ id: 'taak1', t: 'Zaal zoeken', wie: 'nsc', u: wie.users.nsc!.id, tegen: '2026-12-20', klaar: false }])
    expect(await meldingen('nsc')).toContain('📌 Voor jou: Zaal zoeken')
    // Iemand van buiten het comité kan je geen taak geven.
    v = (await doe('fed', { id: v.id, actie: 'actie', punt: beker.id, taak: { id: 'taak2', t: 'Folder', u: wie.users.baas!.id } })).verg!
    expect(v.punten[2]!.acties[1]).toMatchObject({ u: null })
    const mijn = async () => (await mijnVergaderingen(payload, wie.users.nsc!, await kijkerVan(payload, wie.users.nsc))).taken.map((t) => t.t)
    expect(await mijn()).toEqual(['Zaal zoeken'])

    const later = (await doe('fed', { actie: 'maak', van: 'nsc', dag: '2027-01-12', uur: '20:00' })).verg!
    expect(later.open.map((t) => t.t)).toEqual(['Zaal zoeken', 'Folder'])
    const na = (await doe('nsc', { id: later.id, actie: 'taak', van: v.id, taak: 'taak1' })).verg!
    expect(na.open.map((t) => t.t)).toEqual(['Folder'])
    expect(await mijn()).toEqual([])
    expect((await doe('baas', { id: later.id, actie: 'taak', van: v.id, taak: 'taak2' })).status).toBe(404)
    await doe('fed', { id: later.id, actie: 'weg' })
  })

  it('klaar: wie het mag lezen, ziet het; aanpassen kan pas na heropenen', async () => {
    expect([await pdf('fed', v.id), await pdf('nsc', v.id), await pdf('baas', v.id), await pdf(null, v.id)]).toEqual([200, 200, 404, 401])
    expect((await zie('fed')).filter((d) => d.id === `v${v.id}`)).toHaveLength(0)
    expect((await doe('nsc', { id: v.id, actie: 'klaar', zicht: 'leden' })).status).toBe(400)
    expect((await doe('nsc', { id: v.id, actie: 'klaar', zicht: 'clubs' })).verg!.status).toBe('klaar')
    expect([await pdf('baas', v.id), await pdf('fan', v.id), await pdf(null, v.id)]).toEqual([200, 404, 401])
    expect((await zie('baas')).map((d) => d.id)).toContain(`v${v.id}`)
    expect((await zie('speler')).map((d) => d.id)).not.toContain(`v${v.id}`)
    for (const n of ['baas', 'hulp', 'ander']) expect(await meldingen(n)).toEqual(['📄 Verslag: Nationaal Sportcomité'])
    expect((await doe('nsc', { id: v.id, actie: 'punt', t: 'Te laat' })).status).toBe(409)
    expect((await doe('nsc', { id: v.id, actie: 'taak', taak: 'taak2' })).status).toBe(200)
    expect((await doe('nsc', { id: v.id, actie: 'heropen' })).verg!.status).toBe('open')
    expect(await pdf('baas', v.id)).toBe(404)
  })

  it('een clubverslag: de federatie ziet het niet, een speler van de club wel als het voor de leden is', async () => {
    let c = (await doe('baas', { actie: 'maak', van: 'club', dag: '2026-12-03', uur: '19:30' })).verg!
    expect(c.aanwezig.map((a) => a.n)).toEqual(['baas', 'hulp'])
    expect((await doe('baas', { id: c.id, actie: 'klaar', zicht: 'leden' })).status).toBe(409)
    c = (await doe('hulp', { id: c.id, actie: 'punt', punt: c.punten[0]!.id, v: 'Kantine wordt geverfd' })).verg!
    expect((await doe('fed', { id: c.id, actie: 'weg' })).status).toBe(404)
    await doe('baas', { id: c.id, actie: 'klaar', zicht: 'leden' })
    expect([await pdf('speler', c.id), await pdf('fan', c.id), await pdf('fed', c.id), await pdf('ander', c.id)]).toEqual([200, 404, 404, 404])
    expect(await meldingen('speler')).toHaveLength(1)
    expect(await meldingen('fan')).toHaveLength(0)
  })

  it('opladen: enkel echte bestanden, en elk ziet wat voor hem is', async () => {
    const f = { titel: 'Huur', soort: 'ander', van: 'club', zicht: 'intern' }
    expect(await laad('fan', 'a.pdf', '%PDF-1.4 x', f)).toBe(403)
    expect(await laad('baas', 'a.exe', 'MZ', f)).toBe(400)
    expect(await laad('baas', 'a.pdf', '<html>', f)).toBe(400)
    expect(await laad('baas', 'a.pdf', '%PDF-1.4 x', { ...f, van: 'federatie' })).toBe(403)
    expect(await laad('nsc', 'a.pdf', '%PDF-1.4 x', { ...f, van: 'federatie', orgaan: 'weer' })).toBe(403)
    expect(await laad('baas', 'a.pdf', '%PDF-1.4 x', f)).toBe(200)
    const d = (await zie('hulp')).find((x) => x.titel === 'Huur')!
    expect(d).toMatchObject({ mag: true, clubId: clubA, zicht: 'intern' })
    const id = d.id.slice(1)
    expect([(await open('hulp', id)).status, (await open('fed', id)).status, (await open('speler', id)).status, (await open(null, id)).status]).toEqual([200, 404, 404, 401])
    const r = await open('baas', id)
    expect([r.headers.get('content-type'), r.headers.get('x-content-type-options'), await r.text()]).toEqual(['application/pdf', 'nosniff', '%PDF-1.4 x'])
    expect((await post(documentenRoute, 'ander', { id: Number(id), actie: 'weg' })).status).toBe(404)
    expect((await post(documentenRoute, 'hulp', { id: Number(id), actie: 'wijzig', titel: 'Huur zaal', soort: 'ander', zicht: 'iedereen' })).status).toBe(200)
    expect((await zie(null)).map((x) => x.titel)).toContain('Huur zaal')
    const { bestand } = await payload.findByID({ collection: 'documenten', id: Number(id), overrideAccess: true })
    const schijf = path.join(resolveMediaDir(), 'documenten', bestand!)
    await fs.access(schijf)
    expect((await post(documentenRoute, 'hulp', { id: Number(id), actie: 'weg' })).status).toBe(200)
    await expect(fs.access(schijf)).rejects.toThrow()
  })

  it('overnemen van krachtbal.be: elk document één keer, en verborgen blijft verborgen', async () => {
    const seizoen = seasonFromDate(new Date())
    const html = (url: string) => (url.includes('org=1') ? '<a href="verslagen/1/01_NSC_17092026.pdf">01_NSC_17092026.pdf</a>' : '')
    const haal = async (url: string) => ({ status: 200, html: html(url) })
    expect(await documentenBijwerken(payload)).toBe(0)
    expect(await documentenOvernemen(payload, seizoen, haal)).toEqual({ nieuw: 1, samen: 1 })
    expect(await documentenOvernemen(payload, seizoen, haal)).toEqual({ nieuw: 0, samen: 1 })
    await expect(documentenOvernemen(payload, '../x', haal)).rejects.toThrow()
    await expect(documentenOvernemen(payload, 'algemeen', async () => Promise.reject(new Error('weg')))).rejects.toThrow('krachtbal.be antwoordt niet')
    const d = (await zie(null)).find((x) => x.bron)!
    expect(d).toMatchObject({ titel: 'Verslag', orgaan: 'nsc', datum: '2026-09-17', seizoen, zicht: 'iedereen', mag: false })
    // Bron onbereikbaar: de lezer gaat naar krachtbal.be zelf. Lukt het, dan bewaren we het voorgoed.
    const id = d.id.slice(1)
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('weg'))
    const r = await open(null, id)
    expect([r.status, r.headers.get('location')]).toEqual([302, 'https://www.krachtbal.be/verslagen/1/01_NSC_17092026.pdf'])
    net.mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'https://evil.be/x.pdf' } }))
    expect((await open(null, id)).status).toBe(302)
    net.mockResolvedValueOnce(new Response('%PDF-1.7 echt'))
    expect(await (await open(null, id)).text()).toBe('%PDF-1.7 echt')
    net.mockClear()
    expect(await (await open(null, id)).text()).toBe('%PDF-1.7 echt')
    expect(net).not.toHaveBeenCalled()
    net.mockRestore()
    await post(documentenRoute, 'fed', { id: Number(id), actie: 'weg' })
    await documentenOvernemen(payload, seizoen, haal)
    expect((await zie(null)).filter((x) => x.bron)).toHaveLength(0)
    expect((await zie('fed')).filter((x) => x.bron)).toHaveLength(1)
  })

  it('niets via de gewone API, en alles gaat mee weg met de club of het account', async () => {
    for (const collection of ['vergaderingen', 'documenten', 'organen'] as const) await expect(payload.find({ collection, overrideAccess: false, user: wie.users.fed as never })).rejects.toThrow()
    await persoonlijkeBijzakenWissen(payload, wie.users.nsc!.id)
    expect((await laadOrganen(payload)).find((o) => o.code === 'nsc')!.leden[1]).toEqual({ n: 'Nora', f: 'Lid', u: null })
    await payload.delete({ collection: 'clubs', id: clubA, overrideAccess: true })
    expect((await payload.count({ collection: 'vergaderingen', where: { club: { equals: clubA } }, overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'vergaderingen', where: { and: [{ club: { exists: false } }, { orgaan: { exists: false } }] }, overrideAccess: true })).totalDocs).toBe(0)
  })
})
