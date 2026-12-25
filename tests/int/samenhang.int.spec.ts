// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { aanvraagBehandelen, aanvraagIndienen, aanvragenVan } from '@/lib/lid-aanvraag'
import { instellingenBewaren } from '@/lib/lidgeld-server'
import { finishMatch } from '@/lib/match-engine'
import { aanduiden } from '@/lib/sr-aanduiding'
import { betrokkenen } from '@/lib/aftrap'
import { verplaatsWedstrijd } from '@/lib/wedstrijd-verplaatsen'
import config from '@/payload.config'

// Wat over de modules heen moet kloppen: wie iets moet weten, hoort het; wie er niets mee te maken heeft, ziet niets.

const S = Date.now()
let payload: Payload
const id: Record<string, number> = {}
const u: Record<string, { id: number }> = {}
const titels = async (wie: string) => (await payload.find({ collection: 'meldingen', where: { user: { equals: u[wie].id } }, sort: '-id', limit: 20, overrideAccess: true })).docs.map((m) => String(m.titel))
const match = async (dagen: number) => Number((await payload.create({ collection: 'matches', data: { homeTeam: id.pA, awayTeam: id.pB, reeks: 'U12A', date: new Date(Date.now() + dagen * 86_400_000).toISOString(), status: 'scheduled' } as never, overrideAccess: true })).id)

describe('samenhang over de modules', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'users', data: { email: `eerste-${S}@sh.be`, password: 'geheim123' }, overrideAccess: true })
    for (const k of ['A', 'B']) {
      id[`c${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `SH${k} ${S}` }, overrideAccess: true })).id)
      id[`p${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `SHP${k} ${S}`, club: id[`c${k}`], category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
      id[`s${k}`] = Number((await payload.create({ collection: 'players', data: { name: `Kind${k} ${S}`, team: id[`p${k}`], shirtNumber: 1 } as never, overrideAccess: true })).id)
    }
    id.off = Number((await payload.create({ collection: 'officials', data: { name: `Ref ${S}`, type: 'scheidsrechter' } as never, overrideAccess: true })).id)
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@sh.be`, password: 'geheim123', name: n, ...data } as never, depth: 0, overrideAccess: true })
      u[n] = (await payload.findByID({ collection: 'users', id: d.id, depth: 0, overrideAccess: true })) as never
    }
    await user('stafA', { roles: ['club-beheerder'], club: id.cA })
    await user('stafB', { roles: ['club-beheerder'], club: id.cB })
    await user('ouderA', { roles: ['viewer'], kinderen: [id.sA] })
    await user('fan', { roles: ['viewer'] })
    // Zoals het scherm Accounts het doet: enkel het account wijst naar het dossier.
    await user('ref', { roles: ['scheidsrechter'], official: id.off })
  }, 90_000)

  it('een scheidsrechter die via zijn account gekoppeld is, hoort dat hij fluit', async () => {
    expect((await payload.findByID({ collection: 'officials', id: id.off, depth: 0, overrideAccess: true })).user).toBe(u.ref.id)
    id.m = await match(9)
    expect(await aanduiden(payload, [{ matchId: id.m, officialId: id.off }])).toEqual({ ok: true, gewijzigd: 1 })
    expect((await titels('ref'))[0]).toContain('Je fluit een wedstrijd')
    await payload.update({ collection: 'users', id: u.ref.id, data: { official: null }, overrideAccess: true })
    expect((await payload.findByID({ collection: 'officials', id: id.off, depth: 0, overrideAccess: true })).user ?? null).toBeNull()
    await payload.update({ collection: 'officials', id: id.off, data: { user: u.ref.id }, overrideAccess: true })
  })

  it('verplaatst: ook ouders horen het, zonder dat er al een selectie is', async () => {
    const m = await payload.findByID({ collection: 'matches', id: id.m, depth: 1, overrideAccess: true })
    expect(await verplaatsWedstrijd(payload, m, new Date(Date.now() + 12 * 86_400_000), { doorUser: 0 })).toEqual({ ok: true, verplaatst: true })
    for (const wie of ['ouderA', 'stafA', 'stafB', 'ref']) expect((await titels(wie))[0]).toContain('Verplaatst')
    expect(await titels('fan')).toEqual([])
    const wie = await betrokkenen(payload, m as never)
    expect(new Set(wie).size).toBe(wie.length)
  })

  it('een wedstrijd die nooit begon, kan niet eindigen', async () => {
    await expect(finishMatch(payload, id.m)).rejects.toThrow('nog niet begonnen')
    expect((await payload.findByID({ collection: 'matches', id: id.m, depth: 0, overrideAccess: true })).status).toBe('scheduled')
  })

  it('metingen en trainingen: enkel de eigen club, en de ouder leest die van zijn kind', async () => {
    const rij = { speler: id.sA, datum: new Date().toISOString(), worp9: 11 }
    const meting = await payload.create({ collection: 'trainingmetingen', data: rij as never, overrideAccess: true })
    const training = await payload.create({ collection: 'trainingen', data: { datum: new Date().toISOString(), club: id.cA, aanwezigen: [id.sA] } as never, overrideAccess: true })
    const ziet = async (wie: string, collection: 'trainingmetingen' | 'trainingen', rid: number) =>
      (await payload.find({ collection, where: { id: { equals: rid } }, user: u[wie] as never, overrideAccess: false }).catch(() => ({ totalDocs: 0 }))).totalDocs
    expect(await Promise.all(['stafA', 'ouderA', 'stafB', 'fan', 'ref'].map((w) => ziet(w, 'trainingmetingen', Number(meting.id))))).toEqual([1, 1, 0, 0, 0])
    expect(await Promise.all(['stafA', 'ouderA', 'stafB', 'fan'].map((w) => ziet(w, 'trainingen', Number(training.id))))).toEqual([1, 0, 0, 0])
    for (const wie of ['stafB', 'ouderA']) await expect(payload.delete({ collection: 'trainingmetingen', id: meting.id, user: u[wie] as never, overrideAccess: false })).rejects.toThrow()
    await expect(payload.create({ collection: 'trainingen', data: {} as never, user: u.stafB as never, overrideAccess: false })).rejects.toThrow()
  })

  it('online inschrijven vraagt meteen wat de club nodig heeft om goed te keuren', async () => {
    await instellingenBewaren(payload, id.cA, { open: true, rekeninghouder: 'SH', iban: 'BE68 5390 0754 7034', schijven: 1, binnenDagen: 14, tarieven: { senioren: 100 } })
    const form = { soortLid: 'speler', voornaam: 'Tien', achternaam: 'Er', birthDate: `${new Date().getFullYear() - 14}-01-01`, geslacht: 'v', ouderNaam: 'Ma', ouderTelefoon: '0470123456', ouderEmail: `ma-${S}@sh.be`, straat: 'S 1', postcode: '8000', gemeente: 'Brugge', akkoord: true }
    expect(await aanvraagIndienen(payload, id.cA, form)).toMatchObject({ ok: false, error: expect.stringContaining('e-mailadres') })
    expect(await aanvraagIndienen(payload, id.cA, { ...form, email: `tien-${S}@sh.be` })).toEqual({ ok: true })
    const [a] = await aanvragenVan(payload, id.cA)
    expect(await aanvraagBehandelen(payload, id.cA, a.id, id.pA)).toMatchObject({ ok: true, lidgeld: false, zonderTarief: true })
  })
})
