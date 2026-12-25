// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seizoenStartJaar } from '@/lib/registratie'
import config from '@/payload.config'
import { POST as route } from '@/app/api/federatie/ledenbestand/route'

// Het ledenbestand inlezen met een echte login: bestand → kolommen → nakijken → inlezen (twee keer mag) →
// terugdraaien. Een bestaand lid wordt aangevuld, niet overschreven en niet naar een andere club verhuisd.

let payload: Payload
const S = Date.now()
const PW = 'ledenbestand-123'
const tok: Record<string, string> = {}
let clubA = 0
let clubB = 0
let u14 = 0
let jan = 0
let ann = 0
const csv = () =>
  [
    'Lidnummer;Naam;Voornaam;Geboortedatum;Geslacht;Club;E-mail;Telefoon',
    `L${S}1;PEETERS;JAN;05/03/2014;M;LB A ${S};ander@test.be;0470 11 22 33`,
    `L${S}2;Maes;Ann;01/01/1990;V;LB A ${S};;`,
    `L${S}3;Nieuw;Kind;02/02/2014;M;LB A ${S};;`,
    `L${S}4;Nieuw;Senior;02/02/1995;M;LB A ${S};;`,
    `L${S}5;Nieuw;Elders;02/02/1995;V;Onbekende Club ${S};;`,
    `;Nieuw;Kind;02/02/2014;M;LB A ${S};;`,
    `;Fout;;99/99/2014;M;LB A ${S};;`,
  ].join('\n')

async function login(wie: string, data: Record<string, unknown>) {
  await payload.create({ collection: 'users', data: { email: `lb-${wie}-${S}@test.be`, password: PW, ...data } as never, overrideAccess: true })
  tok[wie] = String((await payload.login({ collection: 'users', data: { email: `lb-${wie}-${S}@test.be`, password: PW } })).token)
}
const doe = async (body: Record<string, unknown> | FormData, wie = 'fed') => {
  const f = body instanceof FormData
  const r = await route(new Request('http://localhost/api/federatie/ledenbestand', { method: 'POST', headers: { ...(f ? {} : { 'Content-Type': 'application/json' }), Authorization: `JWT ${tok[wie]}` }, body: f ? body : JSON.stringify(body) }))
  return { status: r.status, j: (await r.json()) as Record<string, never> & { error?: string } }
}
const speler = (id: number) => payload.findByID({ collection: 'players', id, depth: 0, overrideAccess: true })

describe('ledenbestand', () => {
  let b: { rijen: string[][]; titelrij: number; kolommen: Record<string, number> }
  // De instelling is van alle tests samen: na afloop staat ze weer zoals ervoor.
  let vorige: { startYear?: unknown }
  afterAll(() => payload.updateGlobal({ slug: 'season', data: { startYear: vorige.startYear ?? seizoenStartJaar(new Date()) } as never, overrideAccess: true }))
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    vorige = (await payload.findGlobal({ slug: 'season', depth: 0 })) as typeof vorige
    await payload.create({ collection: 'users', data: { email: `lb-eerste-${S}@test.be`, password: PW }, overrideAccess: true })
    clubA = Number((await payload.create({ collection: 'clubs', data: { name: `LB A ${S}` } as never, overrideAccess: true })).id)
    clubB = Number((await payload.create({ collection: 'clubs', data: { name: `LB B ${S}` } as never, overrideAccess: true })).id)
    const t = async (club: number, reeks: string, category: string) => Number((await payload.create({ collection: 'teams', data: { name: `LB ${reeks} ${club} ${S}`, club, reeks, category } as never, overrideAccess: true })).id)
    u14 = await t(clubA, 'U14J', 'U14')
    const b1 = await t(clubB, 'LD', 'senioren')
    await payload.updateGlobal({ slug: 'season', data: { startYear: 2026 }, overrideAccess: true })
    jan = Number((await payload.create({ collection: 'players', data: { team: u14, shirtNumber: 1, name: 'Jan Peeters', birthDate: '2014-03-05', email: 'eigen@test.be' } as never, overrideAccess: true })).id)
    ann = Number((await payload.create({ collection: 'players', data: { team: b1, shirtNumber: 1, name: 'Ann Maes', birthDate: '1990-01-01' } as never, overrideAccess: true })).id)
    await login('fed', { roles: ['federatie'] })
    await login('club', { roles: ['club-beheerder'], club: clubA })
  }, 120_000)

  it('is enkel voor de federatie', async () => {
    expect((await doe({ actie: 'plan', rijen: [] }, 'club')).status).toBe(403)
  })

  it('leest het bestand en toont wat er zou gebeuren, zonder iets te veranderen', async () => {
    const f = new FormData()
    f.append('file', new File([csv()], 'leden.csv', { type: 'text/csv' }))
    b = (await doe(f)).j as never
    expect(b.titelrij).toBe(0)
    expect(b.kolommen).toMatchObject({ nummer: 0, achternaam: 1, voornaam: 2, geboortedatum: 3, geslacht: 4, club: 5 })
    const voor = (await payload.count({ collection: 'players', overrideAccess: true })).totalDocs
    const p = (await doe({ actie: 'plan', ...b })).j as unknown as import('@/lib/ledenbestand-server').LbPlan
    expect(p.telling).toEqual({ nieuw: 2, bestaat: 1, andereClub: 1, club: 1, dubbel: 1, fout: 1 })
    expect(p.onbekendeClubs).toMatchObject([{ naam: `Onbekende Club ${S}`, aantal: 1 }])
    expect(p.voorbeelden.andereClub[0]!.let).toContain(`LB B ${S}`)
    expect((await payload.count({ collection: 'players', overrideAccess: true })).totalDocs).toBe(voor)
  })

  it('leest in, en een tweede keer maakt niemand dubbel', async () => {
    const stuk = { actie: 'inlezen', rijen: b.rijen.slice(1), titelrij: -1, kolommen: b.kolommen, clubs: { [`Onbekende Club ${S}`]: 'nieuw' }, ref: `test-${S}`, inOrde: true }
    expect((await doe(stuk)).j).toMatchObject({ ok: true, nieuw: 3, aangevuld: 1 })
    expect((await doe(stuk)).j).toMatchObject({ ok: true, nieuw: 0, aangevuld: 0 })
    // Jan: aangevuld waar iets ontbrak, zijn eigen mailadres blijft.
    expect(await speler(jan)).toMatchObject({ vergunningsnummer: `L${S}1`, telefoon: '0470 11 22 33', email: 'eigen@test.be', team: u14 })
    // Ann speelt bij club B en blijft daar.
    expect(await speler(ann)).toMatchObject({ club: clubB })
    const nieuw = await payload.find({ collection: 'players', where: { importRef: { equals: `test-${S}` } }, depth: 1, overrideAccess: true })
    const van = (n: string) => nieuw.docs.find((d) => d.name === n)! as unknown as { team: { id: number; name: string }; vergunningsstatus: string; registratieStatus: string; shirtNumber: number }
    expect(van('Kind Nieuw')).toMatchObject({ team: { id: u14 }, vergunningsstatus: 'geldig', registratieStatus: 'goedgekeurd', shirtNumber: 2 })
    expect(van('Senior Nieuw').team.name).toBe(`In te delen LB A ${S}`)
    expect((await payload.count({ collection: 'clubs', where: { name: { equals: `Onbekende Club ${S}` } }, overrideAccess: true })).totalDocs).toBe(1)
  })

  it('draait de invoer terug, zonder aan de bestaande leden te raken', async () => {
    expect((await doe({ actie: 'terug', ref: `test-${S}` })).j).toMatchObject({ weg: 3, gebleven: 0, klaar: true })
    expect(await speler(jan)).toMatchObject({ name: 'Jan Peeters' })
  })
})
