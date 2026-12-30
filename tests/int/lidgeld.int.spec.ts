// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { aanvraagBehandelen, aanvraagIndienen, aanvragenVan } from '@/lib/lid-aanvraag'
import { bankInlezen, betalingBoeken, betalingSchrappen, clubLidgelden, instellingenBewaren, kwijtschelden, lidgeldHerinneringen, lidgeldMaken, mijnLidgeld } from '@/lib/lidgeld-server'
import { clubMet } from '@/lib/club-rechten'
import { huidigSeizoen } from '@/lib/uitlening'
import config from '@/payload.config'

const S = Date.now()
let payload: Payload
let seizoen = ''
const id: Record<string, number> = {}
const vandaag = new Date().toISOString().slice(0, 10)
const form = { voornaam: 'Noor', achternaam: `Maes${S}`, birthDate: `${new Date().getFullYear() - 10}-05-01`, geslacht: 'v', ouderEmail: `ouder-${S}@test.be`, ouderNaam: 'Mia Maes', ouderTelefoon: '0470123456', helpt: ['bar'], opmerking: 'Enkel zondag', telefoon: '', straat: 'Dorp 1', postcode: '8490', gemeente: 'Jabbeke', akkoord: true, toestemmingFoto: true }
const lijst = () => clubLidgelden(payload, id.club, seizoen)

describe('inschrijven en lidgeld', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    seizoen = (await huidigSeizoen(payload)).label
    for (const k of ['', '2']) {
      id[`club${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `Geld${k} ${S}` }, overrideAccess: true })).id)
      id[`team${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `Geld${k} ${S}`, club: id[`club${k}`], category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    }
    // Het allereerste account van een lege databank wordt admin.
    await payload.create({ collection: 'users', data: { email: `eerste-${S}@geld.be`, password: 'geheim123', name: 'Eerste', roles: ['viewer'] } as never, overrideAccess: true })
    id.staf = Number((await payload.create({ collection: 'users', data: { email: `staf-${S}@geld.be`, password: 'geheim123', name: 'Staf', roles: ['club-beheerder'], club: id.club } as never, overrideAccess: true })).id)
  }, 90_000)

  it('dicht tot de club het openzet; een fout rekeningnummer wordt geweigerd', async () => {
    expect(await aanvraagIndienen(payload, id.club, form)).toMatchObject({ ok: false, status: 404 })
    const inst = { open: true, rekeninghouder: 'KBC Test', iban: 'BE68 5390 0754 7034', schijven: 2, binnenDagen: 14, tarieven: { U10: 100, U12: 100, U14: 100 } }
    expect(await instellingenBewaren(payload, id.club, { ...inst, iban: 'BE00 1111 2222 3333' })).toMatchObject({ ok: false })
    expect(await instellingenBewaren(payload, id.club, inst)).toEqual({ ok: true })
    expect(await lidgeldMaken(payload, id.club2)).toMatchObject({ ok: false, status: 409 })
  })

  it('aanvraag → goedgekeurd → lid, ouder en lidgeld, ook bij dubbel tikken maar één keer', async () => {
    expect(await aanvraagIndienen(payload, id.club, form)).toEqual({ ok: true })
    expect(await aanvraagIndienen(payload, id.club, form)).toEqual({ ok: true })
    const [a, ...meer] = await aanvragenVan(payload, id.club)
    expect(meer).toEqual([])
    expect(await aanvraagBehandelen(payload, id.club2, a.id, id.team2)).toMatchObject({ ok: false, status: 404 })
    expect(await aanvraagBehandelen(payload, id.club, a.id, id.team2)).toMatchObject({ ok: false, status: 403 })
    const r = await Promise.all([aanvraagBehandelen(payload, id.club, a.id, id.team), aanvraagBehandelen(payload, id.club, a.id, id.team)])
    expect(r.filter((x) => x.ok)).toHaveLength(1)
    expect(await aanvragenVan(payload, id.club)).toEqual([])
    const p = (await payload.find({ collection: 'players', where: { team: { equals: id.team } }, overrideAccess: true })).docs
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ gemeente: 'Jabbeke', toestemmingFoto: true, registratieStatus: 'concept' })
    id.noor = Number(p[0].id)
    expect((await lijst()).map((x) => [x.playerId, x.beeld.stand, x.beeld.totaal, x.beeld.volgende?.bedrag])).toEqual([[id.noor, 'open', 100, 50]])
    expect(await lidgeldMaken(payload, id.club)).toMatchObject({ gemaakt: 0 })
    expect(await mijnLidgeld(payload, [id.noor])).toMatchObject([{ iban: 'BE68539007547034', rekeninghouder: 'KBC Test' }])
  })

  it('cash boeken, niet te veel, en een vergissing schrappen', async () => {
    const [l] = await lijst()
    expect(await betalingBoeken(payload, id.club2, id.staf, { id: l.id, bedrag: 10, bron: 'cash' })).toMatchObject({ ok: false, status: 404 })
    expect(await betalingBoeken(payload, id.club, id.staf, { id: l.id, bedrag: 101, bron: 'cash' })).toMatchObject({ ok: false, status: 409 })
    expect(await betalingBoeken(payload, id.club, id.staf, { id: l.id, bedrag: Number.NaN, bron: 'cash' })).toMatchObject({ ok: false, status: 400 })
    const r = await Promise.all([1, 2].map(() => betalingBoeken(payload, id.club, id.staf, { id: l.id, bedrag: 100, bron: 'cash' })))
    expect(r.filter((x) => x.ok)).toHaveLength(1)
    const [vol] = await lijst()
    expect(vol.beeld.stand).toBe('betaald')
    expect(await betalingSchrappen(payload, id.club2, vol.betalingen[0].id)).toMatchObject({ ok: false, status: 404 })
    expect(await betalingSchrappen(payload, id.club, vol.betalingen[0].id)).toEqual({ ok: true })
    expect((await lijst())[0].beeld.stand).toBe('open')
  })

  it('een bankafschrift boekt op de mededeling, nooit dubbel, nooit bij een andere club', async () => {
    const [l] = await lijst()
    await betalingBoeken(payload, id.club, id.staf, { id: l.id, bedrag: 20, bron: 'overschrijving' })
    const csv = `Datum;Bedrag;Mededeling;Referentie\n${vandaag};20,00;${l.ogm};${S}A\n${vandaag};30,00;${l.ogm};${S}B\n${vandaag};99,00;zomaar;${S}C`
    expect(await bankInlezen(payload, id.club2, id.staf, csv)).toEqual({ geboekt: 0, al: 0 })
    expect(await bankInlezen(payload, id.club, id.staf, csv)).toEqual({ geboekt: 1, al: 1 })
    expect(await bankInlezen(payload, id.club, id.staf, csv)).toEqual({ geboekt: 0, al: 2 })
    expect((await lijst())[0].beeld).toMatchObject({ stand: 'deels', betaald: 50, open: 50, volgende: { nr: 2 } })
    // Zelfde bedrag, maar overgeschreven ná de handmatige boeking: dat is een nieuwe betaling.
    await betalingBoeken(payload, id.club, id.staf, { id: l.id, bedrag: 10, bron: 'overschrijving' })
    const morgen = new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10)
    expect(await bankInlezen(payload, id.club, id.staf, `Datum;Bedrag;Mededeling;Referentie\n${morgen};10,00;${l.ogm};${S}D`)).toEqual({ geboekt: 1, al: 0 })
    expect((await lijst())[0].beeld).toMatchObject({ betaald: 70, open: 30 })
  })

  it('te laat: één herinnering per schijf, en niets na kwijtschelden', async () => {
    const [l] = await lijst()
    await payload.update({ collection: 'lidgelden', id: l.id, data: { schijven: [{ bedrag: 100, vervaldag: '2020-01-01' }] }, overrideAccess: true })
    const n = () => payload.count({ collection: 'meldingen', where: { sleutel: { like: `lidgeld|${l.id}|` } }, overrideAccess: true }).then((r) => r.totalDocs)
    await lidgeldHerinneringen(payload)
    await lidgeldHerinneringen(payload)
    expect(await n()).toBe(1)
    await kwijtschelden(payload, id.club, l.id, true)
    expect(await mijnLidgeld(payload, [id.noor])).toEqual([])
  })

  it('zonder geboortedatum telt de categorie van de ploeg', async () => {
    const p = await payload.create({ collection: 'players', data: { name: `Zonder ${S}`, team: id.team, shirtNumber: 9, vergunningsstatus: 'geen' } as never, overrideAccess: true })
    expect(await lidgeldMaken(payload, id.club)).toEqual({ gemaakt: 1, zonderTarief: [] })
    expect((await lijst()).find((x) => x.playerId === Number(p.id))?.soort).toBe('U12')
  })

  it('enkel de staf, en niemand rechtstreeks via de API', async () => {
    expect(clubMet({ roles: ['club-lid'], club: id.club, clubFuncties: ['coach'] }, 'geld')).toBeNull()
    expect(clubMet({ roles: ['club-beheerder'], club: id.club }, 'geld')).toBe(id.club)
    const user = await payload.findByID({ collection: 'users', id: id.staf, overrideAccess: true })
    for (const c of ['lidgelden', 'lidgeld-betalingen', 'lid-aanvragen', 'club-lidgeld'] as const) {
      await expect(payload.find({ collection: c, overrideAccess: false, user: { ...user, collection: 'users' } as never })).rejects.toThrow()
    }
  })
})
