// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))
vi.mock('@/lib/sse-hub', async (origineel) => ({ ...(await origineel<Record<string, unknown>>()), rateLimit: () => true }))

import { POST as agendaRoute } from '@/app/api/agenda/route'
import { POST as bestelRoute } from '@/app/api/bestellen/route'
import { POST as beheerRoute } from '@/app/api/federatie/bestellingen/route'
import { persoonlijkeBijzakenWissen } from '@/lib/account-opruimen'
import { agendaDagelijks, type AgendaItem, instapOvernemen, laadAgenda } from '@/lib/agenda-server'
import { dateStrBE, shiftDateStr } from '@/lib/datetime'
import { alleBestellingen, type Betaalinfo, mijnBestellingen } from '@/lib/winkel-server'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const post = async <T = object>(route: (r: Request) => Promise<Response>, als: string | null, body: unknown) => {
  const r = await route(new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(als ? { authorization: als } : {}) }, body: JSON.stringify(body) }))
  return { status: r.status, ...((await r.json()) as T & { error?: string }) }
}
const doe = (als: string | null, body: unknown) => post(agendaRoute, als, body)
const nu = dateStrBE()
const over = (n: number) => shiftDateStr(nu, n)
const zie = async (als: string | null, titel: string): Promise<AgendaItem | undefined> => (await laadAgenda(payload, als ? wie.users[als] : null)).find((a) => a.titel === `${titel} ${S}`)
const meldingen = async (n: string) => (await payload.find({ collection: 'meldingen', where: { user: { equals: wie.users[n]!.id } }, sort: 'id', limit: 50, overrideAccess: true })).docs.map((m) => m.titel.replace(` ${S}`, ''))

describe('agenda en ballen bestellen', () => {
  let [clubA, clubB] = [0, 0]
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const collection of ['activiteiten', 'bestellingen', 'artikelen'] as const) await payload.delete({ collection, where: { id: { exists: true } }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    clubA = await club('A')
    clubB = await club('B')
    for (const [n, rol, c] of [['fed', 'federatie', null], ['a', 'club-beheerder', clubA], ['a2', 'club-medewerker', clubA], ['b', 'club-beheerder', clubB], ['jan', 'viewer', clubA], ['piet', 'viewer', null], ['els', 'viewer', null]] as const) {
      const u = await payload.create({ collection: 'users', data: { email: `${n}-${S}@ag.be`, password: 'geheim123', name: n, roles: [rol] as never, club: c }, overrideAccess: true })
      wie.users[n] = { id: Number(u.id), name: n, email: u.email, roles: [rol], club: c } as never
    }
  }, 90_000)

  it('instaptornooi: een club schrijft één keer in met haar ploegen, en past het aan', async () => {
    const t = { actie: 'bewaar', soort: 'instap', titel: `Instap ${S}`, dag: over(20), plaats: 'Menen', inschrijven: 'ploegen', max: 4 }
    expect((await doe(null, t)).status).toBe(401)
    expect((await doe('jan', t)).status).toBe(403)
    expect((await doe('fed', { ...t, dag: '2027-02-31' })).status).toBe(400)
    expect((await doe('fed', { ...t, link: 'javascript:1' })).status).toBe(400)
    expect((await doe('fed', t)).status).toBe(200)
    const { id } = (await zie(null, 'Instap'))!
    expect((await doe('jan', { id, actie: 'inschrijf', aantallen: { U8: 1 } })).status).toBe(403)
    expect((await doe('a', { id, actie: 'inschrijf', aantallen: {} })).status).toBe(400)
    await Promise.all([doe('a', { id, actie: 'inschrijf', aantallen: { U8: 1, U10: 1 } }), doe('a2', { id, actie: 'inschrijf', aantallen: { U8: 1, U10: 1 } })])
    let a = (await zie('a2', 'Instap'))!
    expect(a).toMatchObject({ bezet: 2, mijn: { aantallen: { U8: 1, U10: 1 }, wacht: false }, lijst: null, mag: false })
    expect((await doe('b', { id, actie: 'inschrijf', aantallen: { U12: 3 } })).status).toBe(200)
    expect((await zie('b', 'Instap'))!.mijn).toMatchObject({ wacht: true })
    // Een bezoeker ziet welke clubs komen, niet wie er wacht.
    a = (await zie(null, 'Instap'))!
    expect(a).toMatchObject({ clubs: [{ naam: `A ${S}`, ploegen: 2 }], mijn: null, kan: false, lijst: null })
    expect((await zie('fed', 'Instap'))!.lijst!.map((i) => [i.naam, i.wacht])).toEqual([[`A ${S}`, false], [`B ${S}`, true]])
    expect((await doe('a', { id, actie: 'inschrijf', aantallen: { U8: 5 } })).status).toBe(409)
    // Minder ploegen bij A: B schuift door en hoort het.
    expect((await doe('a', { id, actie: 'inschrijf', aantallen: { U8: 1 } })).status).toBe(200)
    expect((await zie('b', 'Instap'))!.mijn).toMatchObject({ wacht: false })
    expect(await meldingen('b')).toEqual(['✅ Je bent erbij: Instap'])
    expect((await doe('fed', { ...t, id, inschrijven: 'personen' })).status).toBe(409)
  })

  it('gewijzigd, afgelast of weg: wie ingeschreven is hoort het', async () => {
    const { id } = (await zie('fed', 'Instap'))!
    const t = { actie: 'bewaar', id, soort: 'instap', titel: `Instap ${S}`, dag: over(20), plaats: 'Menen', inschrijven: 'ploegen', max: 4 }
    await doe('fed', { ...t, info: 'Enkel de tekst wijzigt' })
    expect(await meldingen('a')).toEqual([])
    expect((await doe('b', { ...t, uur: '09:00' })).status).toBe(403)
    await doe('fed', { ...t, uur: '09:00' })
    await doe('fed', { id, actie: 'afgelast' })
    expect((await doe('a', { id, actie: 'inschrijf', aantallen: { U8: 2 } })).status).toBe(409)
    await doe('fed', { id, actie: 'afgelast', afgelast: false })
    await doe('fed', { id, actie: 'weg' })
    expect(await meldingen('a2')).toEqual(['🗓️ Gewijzigd: Instap', '❌ Gaat niet door: Instap', '✅ Gaat toch door: Instap', '❌ Gaat niet door: Instap'])
    expect((await payload.count({ collection: 'activiteit-inschrijvingen', where: { activiteit: { equals: id } }, overrideAccess: true })).totalDocs).toBe(0)
  })

  it('opleiding: per persoon, met wachtlijst; te laat is te laat; een herinnering de dag ervoor', async () => {
    const t = { actie: 'bewaar', soort: 'opleiding', titel: `SR ${S}`, dag: over(1), inschrijven: 'personen', sluit: over(1), max: 1 }
    await doe('fed', t)
    const { id } = (await zie(null, 'SR'))!
    expect((await doe('jan', { id, actie: 'inschrijf', personen: 9 })).status).toBe(200)
    expect((await doe('piet', { id, actie: 'inschrijf', naam: 'Piet zijn zoon' })).status).toBe(200)
    expect((await zie('jan', 'SR'))!).toMatchObject({ bezet: 1, mijn: { personen: 1, wacht: false }, clubs: [] })
    expect((await zie('piet', 'SR'))!).toMatchObject({ mijn: { naam: 'Piet zijn zoon', wacht: true }, lijst: null })
    for (let i = 0; i < 2; i++) await agendaDagelijks(payload)
    expect(await meldingen('jan')).toEqual(['Morgen: SR'])
    expect(await meldingen('piet')).toEqual([])
    // De organisator haalt iemand weg; niemand anders kan dat.
    const jan = (await zie('fed', 'SR'))!.lijst![0]!
    expect((await doe('a', { id, actie: 'haalweg', inschrijving: jan.id })).status).toBe(404)
    await doe('jan', { id, actie: 'uitschrijf' })
    expect(await meldingen('piet')).toEqual(['✅ Je bent erbij: SR'])
    await doe('fed', { ...t, id, sluit: over(-1) })
    expect((await doe('els', { id, actie: 'inschrijf' })).status).toBe(409)
    expect((await doe('piet', { id, actie: 'uitschrijf' })).status).toBe(200)
  })

  it('een club heeft haar eigen activiteiten; de federatie beheert die niet', async () => {
    await doe('a', { actie: 'bewaar', van: 'federatie', soort: 'activiteit', titel: `Eetfestijn ${S}`, dag: over(9), inschrijven: 'personen', prijs: '18.5' })
    const x = (await zie(null, 'Eetfestijn'))!
    expect(x).toMatchObject({ club: `A ${S}`, prijs: 18.5, max: null })
    await doe('els', { id: x.id, actie: 'inschrijf', personen: 4 })
    expect((await zie('a2', 'Eetfestijn'))!).toMatchObject({ mag: true, bezet: 4 })
    expect((await zie('fed', 'Eetfestijn'))!).toMatchObject({ mag: false, lijst: null })
    expect((await doe('b', { id: x.id, actie: 'weg' })).status).toBe(403)
    await persoonlijkeBijzakenWissen(payload, wie.users.els!.id)
    expect((await zie('a', 'Eetfestijn'))!.lijst).toEqual([])
  })

  it('overnemen van krachtbal.be: elk tornooi één keer, en een aanpassing hier blijft', async () => {
    const [j, m, d] = over(40).split('-')
    const haal = async () => ({ status: 200, html: `<h4>Menen - ${d}/${m}/${j}</h4><a href="Instap.pdf"></a>` })
    expect(await instapOvernemen(payload, haal)).toEqual({ nieuw: 1, samen: 1 })
    const x = (await laadAgenda(payload, wie.users.fed)).find((a) => a.titel === 'Instaptornooi Menen')!
    expect(x).toMatchObject({ dag: over(40), sluit: over(33), link: 'https://www.krachtbal.be/Instap.pdf', inschrijven: 'ploegen' })
    await doe('fed', { actie: 'bewaar', id: x.id, soort: 'instap', titel: 'Instap Menen (sporthal)', dag: x.dag, inschrijven: 'ploegen' })
    expect(await instapOvernemen(payload, haal)).toEqual({ nieuw: 0, samen: 1 })
    // Hier verwijderd: het komt er de volgende dag niet opnieuw bij.
    await doe('a', { id: x.id, actie: 'inschrijf', aantallen: { U8: 1 } })
    expect((await doe('fed', { id: x.id, actie: 'weg' })).status).toBe(200)
    expect(await instapOvernemen(payload, haal)).toEqual({ nieuw: 0, samen: 1 })
    expect((await laadAgenda(payload, wie.users.fed)).some((a) => a.id === x.id)).toBe(false)
    expect((await doe('a', { id: x.id, actie: 'inschrijf', aantallen: { U8: 1 } })).status).toBe(404)
    expect((await payload.count({ collection: 'activiteit-inschrijvingen', where: { activiteit: { equals: x.id } }, overrideAccess: true })).totalDocs).toBe(0)
    await expect(instapOvernemen(payload, async () => Promise.reject(new Error('weg')))).rejects.toThrow('antwoordt niet')
  })

  it('bestellen: zonder account met betaalgegevens, een club op factuur', async () => {
    const s = await payload.findGlobal({ slug: 'settings', depth: 0 })
    await payload.updateGlobal({ slug: 'settings', data: { factuurIban: 'BE71 0961 2345 6769', factuurNaam: 'KVKBF vzw' }, overrideAccess: true })
    const b = { aantallen: { 'bal-1000': 2 }, naam: 'An', email: 'an@x.be', levering: 'afhalen' }
    const plaats = (als: string | null, x: object) => post<{ nummer: number; betaal: Betaalinfo | null }>(bestelRoute, als, { ...b, ...x })
    expect((await plaats(null, { aantallen: { 'bal-2500': 1 } })).status).toBe(400)
    expect((await plaats(null, { email: 'x' })).status).toBe(400)
    expect((await plaats(null, { levering: 'verzenden' })).status).toBe(400)
    // Een robot vult ook het verborgen veld in: niets bewaard.
    expect(await plaats(null, { website: 'http://spam' })).toMatchObject({ status: 200, nummer: 0 })
    const een = await plaats(null, { levering: 'verzenden', adres: 'Straat 1, 8000 Brugge', voorClub: true })
    expect(een.betaal).toMatchObject({ bedrag: 150, mededeling: `Bestelling ${een.nummer}` })
    expect(een.betaal!.qr).toContain('EUR150.00')
    const twee = await plaats('a', { voorClub: true, aantallen: { 'bal-4000': 1, 'bal-0800': 3 } })
    expect(twee.betaal).toBeNull()
    expect(await meldingen('fed')).toEqual(['🏐 Bestelling: An', `🏐 Bestelling: A`])
    expect((await mijnBestellingen(payload, wie.users.a2!)).map((x) => [x.id, x.totaal])).toEqual([[twee.nummer, 280]])
    expect(await mijnBestellingen(payload, wie.users.b!)).toEqual([])

    // Afwerken: enkel de federatie. Een prijswijziging raakt een oude bestelling niet.
    const beheer = (als: string, x: object) => post(beheerRoute, als, x)
    expect((await beheer('a', { id: twee.nummer, actie: 'status', status: 'klaar' })).status).toBe(403)
    expect((await beheer('fed', { actie: 'prijzen', prijzen: { 'bal-4000': { prijs: -1 } } })).status).toBe(400)
    expect((await beheer('fed', { actie: 'prijzen', prijzen: { 'bal-4000': { prijs: 130, voorraad: false } } })).status).toBe(200)
    expect((await plaats(null, { aantallen: { 'bal-4000': 1 } })).status).toBe(400)
    await beheer('fed', { id: twee.nummer, actie: 'status', status: 'klaar' })
    expect((await meldingen('a')).at(-1)).toBe(`🏐 Bestelling ${twee.nummer}: klaar om af te halen`)
    expect((await beheer('fed', { id: een.nummer, actie: 'factuur' })).status).toBe(409)
    expect((await beheer('fed', { id: twee.nummer, actie: 'factuur' })).status).toBe(200)
    expect((await beheer('fed', { id: twee.nummer, actie: 'factuur' })).status).toBe(409)
    const f = (await payload.find({ collection: 'facturen', where: { club: { equals: clubA } }, depth: 0, overrideAccess: true })).docs
    expect(f.map((x) => [x.status, x.totaal])).toEqual([['concept', 280]])
    expect((await alleBestellingen(payload)).find((x) => x.id === twee.nummer)).toMatchObject({ factuur: true, status: 'klaar', totaal: 280 })
    await beheer('fed', { id: een.nummer, actie: 'betaald' })
    expect((await alleBestellingen(payload)).find((x) => x.id === een.nummer)).toMatchObject({ betaald: true })
    await payload.updateGlobal({ slug: 'settings', data: { factuurIban: s.factuurIban, factuurNaam: s.factuurNaam }, overrideAccess: true })
  })
})
