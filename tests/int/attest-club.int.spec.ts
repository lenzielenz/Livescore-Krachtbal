// @vitest-environment node

import { PDFDocument } from 'pdf-lib'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Inloggen vervangen door een dubbel: "JWT a" = de staf van club A, "JWT b" = die van club B.
const wie = vi.hoisted(() => ({}) as Record<string, Record<string, unknown>>)
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_payload: unknown, req: Request) => wie[req.headers.get('authorization')?.slice(4) ?? ''] ?? null,
}))

import { POST as attestRoute } from '@/app/api/club/attesten/route'
import { POST as intakeRoute } from '@/app/api/club/intake/route'
import { attestenVanClub, blancoBijClub } from '@/lib/attest-club'
import { attestBeslissen, attestenLijst, attestPubliek } from '@/lib/attest-server'
import { clubTaken } from '@/lib/club-taken'
import { kaartCode } from '@/lib/medische-kaart-code'
import { kaartenOpladen } from '@/lib/medische-kaart-server'
import config from '@/payload.config'

import { attestFoto } from '../fixtures/attest-foto'

// Twee wegen voor een medisch attest: met de persoonlijke QR rechtstreeks naar de federatie; blanco eerst naar de
// club, die het bij het juiste lid voegt, en dan naar de federatie.

let payload: Payload
const S = Date.now()
const id: Record<string, number> = {}
const jpg = async (o: Partial<Parameters<typeof attestFoto>[0]>, naam = 'attest.jpg') => new File([new Uint8Array(await attestFoto({ geschikt: true, nietHoger: false, hoek: 3, ...o }))], naam, { type: 'image/jpeg' })
const doe = async (club: string, body: object) => {
  const r = await attestRoute(new Request('http://localhost/api/club/attesten', { method: 'POST', headers: { authorization: `JWT ${club}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  return [r.status, await r.json()] as const
}
const meldingen = async (user: number) => (await payload.find({ collection: 'meldingen', where: { user: { equals: user } }, sort: '-createdAt', depth: 0, limit: 50, overrideAccess: true })).docs.map((m) => String(m.titel))

describe('een blanco attest gaat langs de club', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'users', data: { email: `eerste-ac-${S}@test.be`, password: 'geheim12345' }, overrideAccess: true })
    for (const k of ['a', 'b', 'leeg']) {
      id[k] = Number((await payload.create({ collection: 'clubs', data: { name: `Attest ${k} ${S}` }, overrideAccess: true })).id)
      id[`ploeg-${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `Attest ${k} ${S}`, club: id[k], category: 'U16', reeks: 'U16M' } as never, overrideAccess: true })).id)
    }
    for (const k of ['a', 'b']) {
      id[`staf-${k}`] = Number((await payload.create({ collection: 'users', data: { email: `staf-${k}-${S}@test.be`, password: 'geheim12345', roles: ['club-beheerder'], club: id[k] } as never, overrideAccess: true })).id)
      wie[k] = { id: id[`staf-${k}`], roles: ['club-beheerder'], club: id[k] }
    }
    id.fed = Number((await payload.create({ collection: 'users', data: { email: `fed-ac-${S}@test.be`, password: 'geheim12345', roles: ['federatie'] } as never, overrideAccess: true })).id)
    const lid = async (naam: string, k: string, extra: object = {}) => Number((await payload.create({ collection: 'players', data: { name: naam, team: id[`ploeg-${k}`], shirtNumber: 5, birthDate: '2011-03-12', geslacht: 'v', ...extra } as never, overrideAccess: true })).id)
    id.kaat = await lid(`Kaat Blad${S}`, 'a', { registratieStatus: 'concept', voornaam: 'Kaat', achternaam: `Blad${S}`, email: `kaat-${S}@test.be` })
    id.lien = await lid(`Lien Blad${S}`, 'a')
    id.vreemd = await lid(`Kaat Blad${S}`, 'b')
    id.ouder = Number((await payload.create({ collection: 'users', data: { email: `ouder-ac-${S}@test.be`, password: 'geheim12345', roles: ['viewer'], kinderen: [id.kaat] } as never, overrideAccess: true })).id)
  }, 120_000)

  it('het blad van club A, zonder login ingescand: het wacht bij A, niet bij de federatie of bij B', async () => {
    const blad = await jpg({ blanco: true, club: id.a })
    expect(await attestPubliek(payload, blad)).toEqual({ ok: false, nodig: 'gegevens', blanco: true, club: { id: id.a, naam: `Attest a ${S}` } })
    // De club op het blad gaat voor op wat iemand aanduidt.
    const r = await attestPubliek(payload, blad, { gegevens: { naam: `Blad${S} Kaat`, geboortedatum: '2011-03-12' }, clubId: id.b })
    expect(r).toMatchObject({ ok: true, status: 'club', club: `Attest a ${S}` })
    expect([await blancoBijClub(payload, id.a), await blancoBijClub(payload, id.b)]).toEqual([1, 0])
    expect((await attestenLijst(payload, 'nakijken')).some((x) => x.opgegeven?.naam.includes(String(S)))).toBe(false)
    expect((await meldingen(id['staf-a']))[0]).toContain('Blanco attest')
    expect((await clubTaken(payload, id.a)).find((t) => t.sleutel === 'attesten')).toMatchObject({ aantal: 1, href: '/club/attesten' })
    const { blanco } = await attestenVanClub(payload, id.a)
    expect(blanco[0]).toMatchObject({ naam: `Blad${S} Kaat`, voorstel: id.kaat }) // niet de naamgenoot bij club B
    id.blad1 = blanco[0]!.id
  }, 120_000)

  it('enkel de staf van die club ziet het bestand en kan er iets mee doen', async () => {
    const mag = async (k: string) => (await payload.find({ collection: 'medische-attesten', where: { id: { equals: id.blad1 } }, user: wie[k] as never, overrideAccess: false })).totalDocs
    expect([await mag('a'), await mag('b')]).toEqual([1, 0])
    expect((await doe('niemand', { id: id.blad1, actie: 'toewijzen', playerId: id.kaat }))[0]).toBe(403)
    expect((await doe('b', { id: id.blad1, actie: 'toewijzen', playerId: id.vreemd }))[0]).toBe(404)
    expect((await doe('a', { id: id.blad1, actie: 'toewijzen', playerId: id.vreemd }))[0]).toBe(404) // een lid van een andere club
    expect((await doe('a', { id: id.blad1, actie: 'toewijzen' }))[0]).toBe(400)
    expect(await blancoBijClub(payload, id.a)).toBe(1)
  })

  it('de club voegt het bij Kaat → het gaat naar de federatie → goedgekeurd', async () => {
    expect((await doe('a', { id: id.blad1, actie: 'toewijzen', playerId: id.kaat }))[0]).toBe(200)
    expect((await doe('a', { id: id.blad1, actie: 'toewijzen', playerId: id.lien }))[0]).toBe(409) // al doorgegeven
    const rij = (await attestenLijst(payload, 'nakijken')).find((x) => x.id === id.blad1)!
    expect([rij.lid?.id, rij.blanco, rij.club]).toEqual([id.kaat, false, `Attest a ${S}`])
    // Ook met alle vakjes juist: een blanco attest keurt nooit zichzelf goed.
    const kaat = () => payload.findByID({ collection: 'players', id: id.kaat, depth: 0, overrideAccess: true })
    expect([(await kaat()).medischAttestBestand, (await kaat()).medischeKeuringOp ?? null]).toEqual([id.blad1, null])
    expect((await meldingen(id.ouder))[0]).toContain('ontvangen')
    expect((await attestenVanClub(payload, id.a)).onderweg.map((o) => [o.id, o.status])).toEqual([[id.blad1, 'nakijken']])

    expect(await attestBeslissen(payload, id.fed, { id: id.blad1, besluit: 'goedkeuren', keuringOp: '2026-11-20' })).toEqual({ ok: true })
    expect(String((await kaat()).medischeKeuringOp).slice(0, 10)).toBe('2026-11-20')
    expect((await kaat()).registratieStatus).toBe('ingediend') // alles volledig: de registratie gaat vanzelf mee
  }, 60_000)

  it('de staf scant een stapel in één PDF: met QR naar de federatie, blanco in de eigen lijst', async () => {
    const pdf = await PDFDocument.create()
    for (const o of [{ playerId: id.lien }, { blanco: true, club: id.a }, { blanco: true }]) {
      const im = await pdf.embedJpg(await attestFoto({ geschikt: true, nietHoger: false, hoek: 1, ...o }))
      pdf.addPage([595, 842]).drawImage(im, { x: 0, y: 0, width: 595, height: 842 })
    }
    const r = await kaartenOpladen(payload, wie.a as never, [new File([new Uint8Array(await pdf.save())], 'stapel.pdf', { type: 'application/pdf' })])
    expect(r.map((x) => x.ok && [x.playerId, x.status])).toEqual([[id.lien, 'goedgekeurd'], [null, 'club'], [null, 'club']])
    expect(await blancoBijClub(payload, id.a)).toBe(2)
  }, 120_000)

  it('de federatie scant een blanco blad van een club: ook dat gaat eerst naar die club', async () => {
    const r = await kaartenOpladen(payload, { id: id.fed, roles: ['federatie'] } as never, [await jpg({ blanco: true, club: id.b })])
    expect(r[0]).toMatchObject({ ok: true, status: 'club', reden: expect.stringContaining(`Attest b ${S}`) })
    expect((await meldingen(id['staf-b']))[0]).toContain('Blanco attest')
    // Blijft het daar liggen, dan kan de federatie het zelf afwerken.
    const rij = (await attestenLijst(payload, 'club')).find((x) => x.club === `Attest b ${S}`)!
    expect(await attestBeslissen(payload, id.fed, { id: rij.id, besluit: 'goedkeuren', playerId: id.vreemd })).toEqual({ ok: true })
    expect(await blancoBijClub(payload, id.b)).toBe(0)
  }, 60_000)

  it('een club zonder verantwoordelijke met een login: rechtstreeks naar de federatie, anders blijft het liggen', async () => {
    const r = await attestPubliek(payload, await jpg({ blanco: true, club: id.leeg }), { gegevens: { naam: `Niemand ${S}`, geboortedatum: '2011-01-01' } })
    expect(r).toMatchObject({ ok: true, status: 'nakijken' })
  }, 60_000)

  it('niet van ons → de federatie zoekt verder; een mislukte foto → weg', async () => {
    const [x, y] = (await attestenVanClub(payload, id.a)).blanco
    expect((await doe('a', { id: x!.id, actie: 'federatie' }))[0]).toBe(200)
    const rij = (await attestenLijst(payload, 'nakijken')).find((r) => r.id === x!.id)!
    expect([rij.lid, rij.club, rij.reden]).toEqual([null, '', expect.stringContaining('kent dit lid niet')])
    expect((await doe('a', { id: y!.id, actie: 'wissen' }))[0]).toBe(200)
    expect((await payload.count({ collection: 'medische-attesten', where: { id: { equals: y!.id } }, overrideAccess: true })).totalDocs).toBe(0)
    expect(await blancoBijClub(payload, id.a)).toBe(0)
  })
})

describe('een lid dat speler wordt, krijgt meteen zijn medisch document', () => {
  afterAll(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
  const schrijfIn = async (voornaam: string) => {
    const body = { voornaam, achternaam: `Nieuw${S}`, birthDate: `${new Date().getFullYear() - 14}-05-01`, geslacht: 'v', email: `${voornaam}-${S}@nieuw.be`, ouderEmail: `mama-${voornaam}-${S}@nieuw.be`, teamId: id['ploeg-a'] }
    const stap = async (b: object) => (await intakeRoute(new Request('http://localhost/api/club/intake', { method: 'POST', headers: { authorization: 'JWT a', 'content-type': 'application/json' }, body: JSON.stringify(b) }))).json()
    // Eerst lid, zonder document; met zijn gegevens erbij is het speler en komt het document mee.
    const lid = (await stap({ stap: 'lid', ...body })) as { id: number; document?: unknown }
    expect(lid.document).toBeUndefined()
    return (await stap({ stap: 'speler', id: lid.id, ...body })) as { ok: true; id: number; document: { code: string; gemaild: string | null } }
  }
  it('met zijn eigen code; zonder mail toont de club het op het scherm, en de ouder krijgt een melding', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    const r = await schrijfIn('Fien')
    expect(r.document).toEqual({ code: kaartCode(r.id), gemaild: null })
    const ouder = (await payload.find({ collection: 'users', where: { email: { equals: `mama-fien-${S}@nieuw.be` } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]!
    expect((await meldingen(Number(ouder.id)))[0]).toContain('Medisch attest voor Fien')
  }, 60_000)
  it('is mail ingesteld, dan gaat de PDF meteen naar de ouder', async () => {
    vi.stubEnv('RESEND_API_KEY', 'proef')
    const mails: { to: string[]; subject: string; attachments?: { filename: string; content: string }[] }[] = []
    vi.stubGlobal('fetch', async (_u: string, o: { body: string }) => {
      mails.push(JSON.parse(o.body))
      return new Response('{}', { status: 200 })
    })
    const r = await schrijfIn('Noor')
    expect(r.document.gemaild).toBe(`mama-noor-${S}@nieuw.be`)
    const m = mails.find((x) => x.attachments?.length)!
    expect([m.to, m.subject, m.attachments![0]!.filename]).toEqual([[`mama-noor-${S}@nieuw.be`], 'Medisch attest voor Noor', `medisch-attest-${kaartCode(r.id)}.pdf`])
    expect(Buffer.from(m.attachments![0]!.content, 'base64').subarray(0, 5).toString()).toBe('%PDF-')
  }, 60_000)
})
