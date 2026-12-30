// @vitest-environment node

import { PDFDocument } from 'pdf-lib'
import { getPayload, type Payload } from 'payload'
import { describe, it, beforeAll, expect } from 'vitest'

import config from '@/payload.config'
import { kaartAanvragen, keuringInvoeren } from '@/lib/medische-kaart'
import { lidOpslaan, ouderOpslaan } from '@/lib/registratie-server'

// Een jeugdspeler hangt bij de ouder: de ouder ziet het dossier, vraagt de medische kaart aan en voert
// de keuring in; de club hoort het. Een ander account kan dat niet.

let payload: Payload
const STAMP = Date.now()
const ids = { club: 0, ploeg: 0, kind: 0, beheerder: 0, ouder: 0 }
const ouderMail = `ouder-${STAMP}@test.be`

const meldingenVan = async (user: number) =>
  (await payload.find({ collection: 'meldingen', where: { user: { equals: user } }, sort: '-createdAt', limit: 10, overrideAccess: true })).docs
const gebruiker = (id: number) => payload.findByID({ collection: 'users', id, depth: 0, overrideAccess: true })
const kinderen = (u: { kinderen?: unknown }) =>
  (Array.isArray(u.kinderen) ? u.kinderen : []).map((k) => Number(k && typeof k === 'object' ? (k as { id: unknown }).id : k))

async function pdf(): Promise<File> {
  const d = await PDFDocument.create()
  d.addPage()
  return new File([Buffer.from(await d.save())], 'kaart.pdf', { type: 'application/pdf' })
}

describe('ouders van jeugdspelers', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    // In een lege databank wordt de eerste gebruiker admin; zo is de beheerder hieronder gewone clubstaf.
    await payload.create({ collection: 'users', data: { email: `eerste-${STAMP}@test.be`, password: 'ouder-test-123' }, overrideAccess: true })
    ids.club = Number((await payload.create({ collection: 'clubs', data: { name: `Ouders ${STAMP}` }, overrideAccess: true })).id)
    ids.ploeg = Number(
      (await payload.create({ collection: 'teams', data: { name: `Ouders U12 ${STAMP}`, club: ids.club, category: 'U12' }, overrideAccess: true })).id,
    )
    ids.beheerder = Number(
      (
        await payload.create({
          collection: 'users',
          data: { email: `ob-${STAMP}@test.be`, password: 'ouder-test-123', roles: ['club-beheerder'], club: ids.club },
          overrideAccess: true,
        })
      ).id,
    )
  }, 90_000)

  it('de club vult het adres van de ouder in → de ouder krijgt een login met het kind', async () => {
    const r = await lidOpslaan(payload, ids.club, {
      teamId: ids.ploeg,
      voornaam: 'Mila',
      achternaam: `Ouders${STAMP}`,
      birthDate: '2017-03-01',
      geslacht: 'v',
      soortLid: 'speler',
      ouderEmail: ouderMail.toUpperCase(),
    })
    expect(r.ok).toBe(true)
    ids.kind = (r as { id: number }).id
    const res = await payload.find({ collection: 'users', where: { email: { equals: ouderMail } }, overrideAccess: true, depth: 0 })
    expect(res.docs).toHaveLength(1)
    ids.ouder = Number(res.docs[0].id)
    expect(kinderen(res.docs[0])).toEqual([ids.kind])
    expect(res.docs[0].roles).toEqual(['club-lid'])
    // Een ongeldig adres gaat niet.
    expect(
      await lidOpslaan(payload, ids.club, { playerId: ids.kind, teamId: ids.ploeg, voornaam: 'Mila', achternaam: `Ouders${STAMP}`, birthDate: '2017-03-01', geslacht: 'v', soortLid: 'speler', ouderEmail: 'nee' }),
    ).toMatchObject({ ok: false, status: 400 })
  })

  it('de ouder vraagt de medische kaart aan → de club hoort het', async () => {
    const r = await kaartAanvragen(payload, await gebruiker(ids.ouder), ids.kind)
    expect(r.ok).toBe(true)
    const a = await payload.findByID({ collection: 'medische-kaart-aanvragen', id: (r as { id: number }).id, overrideAccess: true })
    expect(a.via).toBe('ouder')
    expect((await meldingenVan(ids.beheerder))[0].titel).toContain('Een ouder vroeg de medische kaart')
  })

  it('de ouder laadt het attest op; zonder QR kijkt de federatie het na; de club hoort het', async () => {
    const ouder = await gebruiker(ids.ouder)
    expect(await keuringInvoeren(payload, ouder, ids.kind, { datum: '2026-09-15', bestand: null })).toMatchObject({ ok: false, status: 400 })
    // Een PDF zonder QR (bv. het eigen formulier van de arts): bewaard, maar niet vanzelf goedgekeurd.
    expect(await keuringInvoeren(payload, ouder, ids.kind, { datum: '2026-09-15', bestand: await pdf() })).toMatchObject({ ok: true, status: 'nakijken' })
    const p = await payload.findByID({ collection: 'players', id: ids.kind, depth: 0, overrideAccess: true })
    expect(p.medischeKeuringOp ?? null).toBeNull()
    expect(p.medischAttestBestand).toBeTruthy()
    expect((await meldingenVan(ids.beheerder))[0].titel).toContain('Nieuw medisch attest')
    // De ouder mag het attest van zijn kind lezen, een vreemde niet.
    const attest = await payload.find({ collection: 'medische-attesten', where: { player: { equals: ids.kind } }, user: ouder, overrideAccess: false })
    expect(attest.docs).toHaveLength(1)
  })

  it('een ander account kan niets voor dit kind', async () => {
    const vreemd = await payload.create({ collection: 'users', data: { email: `vreemd-${STAMP}@test.be`, password: 'ouder-test-123', roles: ['viewer'] }, overrideAccess: true })
    expect((await kaartAanvragen(payload, vreemd, ids.kind)).ok).toBe(false)
    expect(await keuringInvoeren(payload, vreemd, ids.kind, { datum: '2026-09-15', bestand: await pdf() })).toMatchObject({ ok: false, status: 403 })
    await expect(
      payload.find({ collection: 'medische-attesten', where: { player: { equals: ids.kind } }, user: vreemd, overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('verandert de club het adres, dan verliest de vorige ouder het dossier', async () => {
    const nieuw = `ouder2-${STAMP}@test.be`
    const r = await lidOpslaan(payload, ids.club, {
      playerId: ids.kind,
      teamId: ids.ploeg,
      voornaam: 'Mila',
      achternaam: `Ouders${STAMP}`,
      birthDate: '2017-03-01',
      geslacht: 'v',
      soortLid: 'speler',
      ouderEmail: nieuw,
    })
    expect(r.ok).toBe(true)
    expect(kinderen(await gebruiker(ids.ouder))).toEqual([])
    const tweede = (await payload.find({ collection: 'users', where: { email: { equals: nieuw } }, overrideAccess: true, depth: 0 })).docs[0]
    expect(kinderen(tweede)).toEqual([ids.kind])
  })

  it('twee ouders: allebei een login met het kind; een adres weghalen raakt de andere ouder niet', async () => {
    const a = `mama-${STAMP}@test.be`
    const b = `papa-${STAMP}@test.be`
    const basis = { playerId: ids.kind, teamId: ids.ploeg, voornaam: 'Mila', achternaam: `Ouders${STAMP}`, birthDate: '2017-03-01', geslacht: 'v', soortLid: 'speler' }
    expect((await lidOpslaan(payload, ids.club, { ...basis, ouderEmail: a, ouder2Email: b })).ok).toBe(true)
    const zoek = async (mail: string) => (await payload.find({ collection: 'users', where: { email: { equals: mail } }, overrideAccess: true, depth: 0 })).docs[0]!
    expect([kinderen(await zoek(a)), kinderen(await zoek(b))]).toEqual([[ids.kind], [ids.kind]])
    expect((await lidOpslaan(payload, ids.club, { ...basis, ouderEmail: a, ouder2Email: null })).ok).toBe(true)
    expect([kinderen(await zoek(a)), kinderen(await zoek(b))]).toEqual([[ids.kind], []])
    expect((await lidOpslaan(payload, ids.club, { ...basis, ouderEmail: 'fout', ouder2Email: b })).ok).toBe(false)
  })

  it('een ouder koppel je rechtstreeks aan zijn kinderen, met zijn eigen naam', async () => {
    const zoek = async (email: string) => (await payload.find({ collection: 'users', where: { email: { equals: email } }, depth: 0, overrideAccess: true })).docs[0]!
    const lid = { teamId: ids.ploeg, achternaam: `Koppel${STAMP}`, geslacht: 'm', soortLid: 'speler' }
    const een = (await lidOpslaan(payload, ids.club, { ...lid, voornaam: 'Tom', birthDate: '2016-03-01' })) as { id: number }
    const twee = (await lidOpslaan(payload, ids.club, { ...lid, voornaam: 'Kaat', birthDate: '2017-03-01' })) as { id: number }
    const email = `koppel-${STAMP}@test.be`
    expect(await ouderOpslaan(payload, ids.club, { naam: ' Els  Koppel ', email: email.toUpperCase(), kinderen: [een.id, twee.id] })).toMatchObject({ ok: true })
    expect((await zoek(email)).name).toBe('Els Koppel')
    expect(kinderen(await zoek(email)).sort()).toEqual([een.id, twee.id].sort())
    // De lijst is volledig: wie er niet meer in staat, gaat eraf. Een bestaande naam blijft van hem.
    expect(await ouderOpslaan(payload, ids.club, { naam: 'Iemand anders', email, kinderen: [twee.id] })).toMatchObject({ ok: true })
    expect([kinderen(await zoek(email)), (await zoek(email)).name]).toEqual([[twee.id], 'Els Koppel'])
    // Hoogstens twee ouders, enkel leden van de eigen club, en niet niemand.
    expect(await ouderOpslaan(payload, ids.club, { naam: 'B', email: `b-${STAMP}@koppel.be`, kinderen: [twee.id] })).toMatchObject({ ok: true })
    expect(await ouderOpslaan(payload, ids.club, { naam: 'C', email: `c-${STAMP}@koppel.be`, kinderen: [een.id, twee.id] })).toMatchObject({ ok: false, status: 409 })
    expect((await payload.findByID({ collection: 'players', id: een.id, depth: 0, overrideAccess: true })).ouderEmail ?? null).toBeNull()
    const ander = await payload.create({ collection: 'clubs', data: { name: `Ander ${STAMP}` }, overrideAccess: true })
    expect(await ouderOpslaan(payload, Number(ander.id), { naam: 'D', email, kinderen: [twee.id] })).toMatchObject({ ok: false, status: 404 })
    expect(await ouderOpslaan(payload, ids.club, { naam: 'E', email: `e-${STAMP}@koppel.be`, kinderen: [] })).toMatchObject({ ok: false, status: 400 })
  })

  it('wie niet speelt, hoeft geen ploeg te kiezen en krijgt geen rugnummer; een speler wel', async () => {
    const lid = { teamId: null, achternaam: `Bestuur${STAMP}`, birthDate: '1980-03-01', geslacht: 'v', email: `bestuur-${STAMP}@test.be` }
    const r = await lidOpslaan(payload, ids.club, { ...lid, voornaam: 'Rita', soortLid: 'lid' })
    expect(r).toMatchObject({ ok: true })
    const p = await payload.findByID({ collection: 'players', id: (r as { id: number }).id, depth: 0, overrideAccess: true })
    expect([p.soortLid, p.shirtNumber, Number(p.team)]).toEqual(['lid', 0, ids.ploeg])
    expect(await lidOpslaan(payload, ids.club, { ...lid, voornaam: 'Rik', soortLid: 'speler' })).toMatchObject({ ok: false, status: 400 })
    // Gaat ze toch spelen, dan krijgt ze een nummer.
    expect(await lidOpslaan(payload, ids.club, { ...lid, playerId: Number(p.id), voornaam: 'Rita', soortLid: 'speler', teamId: ids.ploeg })).toMatchObject({ ok: true })
    expect(Number((await payload.findByID({ collection: 'players', id: p.id, depth: 0, overrideAccess: true })).shirtNumber)).toBeGreaterThan(0)
  })
})
