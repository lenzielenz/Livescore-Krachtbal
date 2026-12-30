// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'

import { attestBeslissen, attestOpslaan } from '@/lib/attest-server'
import { nieuweSpelers, speeltNiet, vraagLid, wordLid, wordSpeler, zonderFiche } from '@/lib/intake-server'
import { ledenIndienen, registratiesBeoordelen } from '@/lib/registratie-server'
import config from '@/payload.config'

const S = Date.now()
let payload: Payload
const id: Record<string, number> = {}
const jaar = new Date().getFullYear()
const wie = { voornaam: 'Noor', achternaam: `Balie${S}`, birthDate: `${jaar - 10}-05-01` }
const rest = { geslacht: 'v', ouderEmail: `mama-${S}@balie.be`, telefoon: '0470 12 34 56' }
const lees = (pid: number) => payload.findByID({ collection: 'players', id: pid, depth: 0, overrideAccess: true })
const stand = async (pid: number) => (await nieuweSpelers(payload, id.club)).find((x) => x.id === pid)?.stand
const foto = async () => new File([new Uint8Array(await sharp({ create: { width: 200, height: 280, channels: 3, background: '#fff' } }).png().toBuffer())], 'attest.png', { type: 'image/png' })

describe('een nieuw lid, van de balie tot het veld', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const k of ['', '2']) {
      id[`club${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `Balie${k} ${S}` }, overrideAccess: true })).id)
      id[`team${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `Balie${k} ${S}`, club: id[`club${k}`], category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    }
    id.fed = Number((await payload.create({ collection: 'users', data: { email: `fed-${S}@balie.be`, password: 'geheim123', name: 'Fed', roles: ['federatie'] } as never, overrideAccess: true })).id)
  }, 90_000)

  it('eerst lid: naam en geboortedatum volstaan; twee keer hetzelfde lid kan niet', async () => {
    expect(await wordLid(payload, id.club, { ...wie, birthDate: 'x' })).toMatchObject({ ok: false, error: expect.stringContaining('geboortedatum') })
    expect(await wordLid(payload, id.club, { ...wie, voornaam: ' ' })).toMatchObject({ ok: false })
    const r = await wordLid(payload, id.club, wie)
    if (!r.ok) throw new Error(r.error)
    id.noor = r.id
    expect(await lees(id.noor)).toMatchObject({ soortLid: 'lid', wordtSpeler: true, registratieStatus: 'concept', shirtNumber: 0 })
    expect(await stand(id.noor)).toEqual({ af: 1, actie: 'gegevens', tekst: 'Ontbreekt: geslacht, e-mailadres ouder, ploeg' })
    expect(await wordLid(payload, id.club, wie)).toMatchObject({ ok: false, status: 409 })
    expect(await wordLid(payload, id.club2, wie)).toMatchObject({ ok: false, status: 409, code: 'clubwissel' })
    expect(await nieuweSpelers(payload, id.club2)).toEqual([])
    // Nog geen speler: indienen kan niet.
    expect((await ledenIndienen(payload, id.club, [id.noor])).ingediend).toEqual([])
  })

  it('dan speler: weigert wat niet klopt, en laat het lid dan lid', async () => {
    const stap = { ...rest, id: id.noor, teamId: id.team }
    for (const [x, zin] of [
      [{ ouderEmail: '' }, 'ouder'],
      [{ telefoon: '12' }, 'telefoonnummer'],
      [{ geslacht: '' }, 'geslacht'],
      [{ teamId: '' }, 'ploeg'],
    ] as const) expect(await wordSpeler(payload, id.club, { ...stap, ...x })).toMatchObject({ ok: false, error: expect.stringContaining(zin) })
    expect(await wordSpeler(payload, id.club, { ...stap, teamId: id.team2 })).toMatchObject({ ok: false, status: 403 })
    expect(await wordSpeler(payload, id.club2, stap)).toMatchObject({ ok: false, status: 404 })
    expect((await lees(id.noor)).soortLid).toBe('lid')
  })

  it('met alles erbij is het lid speler, en gaat het naar de dokter', async () => {
    expect(await wordSpeler(payload, id.club, { ...rest, id: id.noor, teamId: id.team })).toMatchObject({ ok: true, id: id.noor })
    expect(await lees(id.noor)).toMatchObject({ soortLid: 'speler', wordtSpeler: false, telefoon: '0470 12 34 56', shirtNumber: 1 })
    expect(await stand(id.noor)).toMatchObject({ af: 2, actie: 'dokter' })
    expect(await wordSpeler(payload, id.club, { ...rest, id: id.noor, teamId: id.team })).toMatchObject({ ok: false, status: 409 })
    expect((await payload.count({ collection: 'users', where: { kinderen: { in: [id.noor] } }, overrideAccess: true })).totalDocs).toBe(1)
  })

  it('speelt niet: blijft gewoon lid en staat nergens meer open', async () => {
    const r = await wordLid(payload, id.club, { voornaam: 'Bert', achternaam: `Balie${S}`, birthDate: '1980-01-01' })
    if (!r.ok) throw new Error(r.error)
    expect(await speeltNiet(payload, id.club2, r.id)).toMatchObject({ ok: false, status: 404 })
    expect(await speeltNiet(payload, id.club, r.id)).toMatchObject({ ok: true })
    expect(await stand(r.id)).toBeUndefined()
    expect(await lees(r.id)).toMatchObject({ soortLid: 'lid', wordtSpeler: false })
    expect(await speeltNiet(payload, id.club, id.noor)).toMatchObject({ ok: false })
  })

  it('wie zelf de club koos: vraagt om lid te worden, en zijn account hangt meteen aan zijn fiche', async () => {
    const maak = async (n: string, club: number) => (await payload.create({ collection: 'users', data: { email: `${n}-${S}@balie.be`, password: 'geheim123', name: `${n} Koos`, roles: ['viewer'], club } as never, overrideAccess: true })) as unknown as { id: number; name: string }
    const [koos, elders] = [await maak('kiezer', id.club), await maak('elders', id.club2)]
    expect((await zonderFiche(payload, id.club)).map((u) => u.id)).toContain(koos.id)
    expect((await zonderFiche(payload, id.club)).map((u) => u.id)).not.toContain(elders.id)
    const ik = (await payload.findByID({ collection: 'users', id: koos.id, depth: 0, overrideAccess: true })) as never
    expect(await vraagLid(payload, ik)).toEqual({ ok: true })
    expect(await wordLid(payload, id.club, { voornaam: 'Kiezer', achternaam: `Koos${S}`, birthDate: '1990-02-02', account: elders.id })).toMatchObject({ ok: false, status: 404 })
    const r = await wordLid(payload, id.club, { voornaam: 'Kiezer', achternaam: `Koos${S}`, birthDate: '1990-02-02', account: koos.id })
    if (!r.ok) throw new Error(r.error)
    const na = await payload.findByID({ collection: 'users', id: koos.id, depth: 0, overrideAccess: true })
    expect(na.player).toBe(r.id)
    expect(na.roles).toContain('club-lid')
    expect((await lees(r.id)).email).toBe(`kiezer-${S}@balie.be`)
    expect((await zonderFiche(payload, id.club)).map((u) => u.id)).not.toContain(koos.id)
    expect(await vraagLid(payload, na as never)).toMatchObject({ ok: false })
  })

  it('attest binnen maar onduidelijk → de federatie kijkt na → goedgekeurd → vanzelf ingediend', async () => {
    const uit = await attestOpslaan(payload, { playerId: id.noor, bestand: await foto(), userId: null, via: 'club' })
    expect(uit.status).toBe('nakijken')
    expect(await stand(id.noor)).toMatchObject({ af: 2, actie: 'nakijken' })
    expect(await attestBeslissen(payload, id.fed, { id: uit.attestId, besluit: 'goedkeuren' })).toEqual({ ok: true })
    expect(await stand(id.noor)).toMatchObject({ af: 3, actie: 'federatie' })
  }, 60_000)

  it('afgekeurd toont de reden; goedgekeurd mag spelen', async () => {
    await registratiesBeoordelen(payload, id.fed, [id.noor], { besluit: 'afkeuren', reden: 'Naam klopt niet' })
    expect(await stand(id.noor)).toMatchObject({ actie: 'afgekeurd', tekst: 'Naam klopt niet' })
    await payload.update({ collection: 'players', id: id.noor, data: { registratieStatus: 'ingediend' }, overrideAccess: true })
    await registratiesBeoordelen(payload, id.fed, [id.noor], { besluit: 'goedkeuren' })
    expect(await stand(id.noor)).toEqual({ af: 5, actie: 'klaar', tekst: 'Mag spelen' })
  })
})
