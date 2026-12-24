// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'

import { attestBeslissen, attestOpslaan } from '@/lib/attest-server'
import { intake, nieuweSpelers } from '@/lib/intake-server'
import { registratiesBeoordelen } from '@/lib/registratie-server'
import config from '@/payload.config'

const S = Date.now()
let payload: Payload
const id: Record<string, number> = {}
const jaar = new Date().getFullYear()
const form = { voornaam: 'Noor', achternaam: `Balie${S}`, birthDate: `${jaar - 10}-05-01`, geslacht: 'v', ouderEmail: `mama-${S}@balie.be`, telefoon: '0470 12 34 56' }
const stand = async (pid: number) => (await nieuweSpelers(payload, id.club)).find((x) => x.id === pid)?.stand
const foto = async () => new File([new Uint8Array(await sharp({ create: { width: 200, height: 280, channels: 3, background: '#fff' } }).png().toBuffer())], 'attest.png', { type: 'image/png' })

describe('een nieuwe speler, van de balie tot het veld', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const k of ['', '2']) {
      id[`club${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `Balie${k} ${S}` }, overrideAccess: true })).id)
      id[`team${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `Balie${k} ${S}`, club: id[`club${k}`], category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    }
    id.fed = Number((await payload.create({ collection: 'users', data: { email: `fed-${S}@balie.be`, password: 'geheim123', name: 'Fed', roles: ['federatie'] } as never, overrideAccess: true })).id)
  }, 90_000)

  it('weigert wat niet klopt, met een zin die iets zegt', async () => {
    for (const [x, zin] of [
      [{ birthDate: 'x' }, 'geboortedatum'],
      [{ ouderEmail: '' }, 'ouder'],
      [{ telefoon: '12' }, 'telefoonnummer'],
      [{ geslacht: '' }, 'geslacht'],
    ] as const) expect(await intake(payload, id.club, { ...form, teamId: id.team, ...x })).toMatchObject({ ok: false, error: expect.stringContaining(zin) })
    expect(await intake(payload, id.club, { ...form, teamId: id.team2 })).toMatchObject({ ok: false, status: 403 })
  })

  it('ingeschreven → naar de dokter; twee keer dezelfde speler kan niet', async () => {
    const r = await intake(payload, id.club, { ...form, teamId: id.team })
    if (!r.ok) throw new Error(r.error)
    id.noor = r.id
    expect(await stand(id.noor)).toMatchObject({ af: 1, actie: 'dokter' })
    expect(await intake(payload, id.club, { ...form, teamId: id.team })).toMatchObject({ ok: false, status: 409 })
    expect(await nieuweSpelers(payload, id.club2)).toEqual([])
    expect((await payload.count({ collection: 'users', where: { kinderen: { in: [id.noor] } }, overrideAccess: true })).totalDocs).toBe(1)
  })

  it('attest binnen maar onduidelijk → de federatie kijkt na → goedgekeurd → vanzelf ingediend', async () => {
    const uit = await attestOpslaan(payload, { playerId: id.noor, bestand: await foto(), userId: null, via: 'club' })
    expect(uit.status).toBe('nakijken')
    expect(await stand(id.noor)).toMatchObject({ af: 1, actie: 'nakijken' })
    expect(await attestBeslissen(payload, id.fed, { id: uit.attestId, besluit: 'goedkeuren' })).toEqual({ ok: true })
    expect(await stand(id.noor)).toMatchObject({ af: 2, actie: 'federatie' })
  }, 60_000)

  it('afgekeurd toont de reden; goedgekeurd mag spelen', async () => {
    await registratiesBeoordelen(payload, id.fed, [id.noor], { besluit: 'afkeuren', reden: 'Naam klopt niet' })
    expect(await stand(id.noor)).toMatchObject({ actie: 'afgekeurd', tekst: 'Naam klopt niet' })
    await payload.update({ collection: 'players', id: id.noor, data: { registratieStatus: 'ingediend' }, overrideAccess: true })
    await registratiesBeoordelen(payload, id.fed, [id.noor], { besluit: 'goedkeuren' })
    expect(await stand(id.noor)).toEqual({ af: 4, actie: 'klaar', tekst: 'Mag spelen' })
  })
})
