// @vitest-environment node

import { getPayload, type CollectionSlug, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => ({ fed: { id: 1, roles: ['federatie'] }, club: { id: 2, roles: ['club-beheerder'] } })[req.headers.get('authorization') ?? ''] ?? null,
}))

import { POST as samen } from '@/app/api/clubs/merge/route'
import { clubInGebruik, clubVelden } from '@/lib/clubs-samenvoegen'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const post = async (als: string, body: unknown) => (await samen(new Request('http://localhost/api', { method: 'POST', headers: { authorization: als }, body: JSON.stringify(body) }))).status

describe('dubbele clubs samenvoegen', () => {
  let [van, naar] = [0, 0]
  const maak = async (collection: CollectionSlug, data: Record<string, unknown>) => Number((await payload.db.create({ collection, data })).id)
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    van = await maak('clubs', { name: `KBC St. X ${S}`, displayTitle: 'x' })
    naar = await maak('clubs', { name: `Sint-X ${S}`, displayTitle: 'x' })
  }, 90_000)

  it('kent elke verwijzing naar een club, ook in een nieuwe collectie', () => {
    // Zit een verwijzing in een groep of lijst, dan ziet de verhuizing ze niet: zet ze dan bovenaan, of breid haar uit.
    type Veld = { type?: string; name?: string; relationTo?: unknown; fields?: Veld[]; flattenedFields?: Veld[]; tabs?: Veld[]; blocks?: Veld[] }
    const diep = (l: Veld[] = []): Veld[] => l.flatMap((v) => [v, ...diep(v.flattenedFields ?? v.fields), ...diep(v.tabs), ...diep(v.blocks)])
    const gevonden = clubVelden(payload)
    for (const c of payload.config.collections) {
      if (c.slug.startsWith('payload-')) continue // wie er een scherm open heeft: verdwijnt vanzelf mee
      const alle = diep(c.flattenedFields as Veld[]).filter((v) => [v.relationTo].flat().includes('clubs'))
      expect(alle.map((v) => v.name).sort(), c.slug).toEqual((gevonden.get(c.slug as CollectionSlug) ?? []).map((v) => v.naam).sort())
    }
    expect(gevonden.size).toBeGreaterThan(30)
  })

  it('alles verhuist, ook wat uniek is per club, en niets gaat verloren', async () => {
    const team = await maak('teams', { name: `X A ${S}`, club: van, reeks: '1NAH', category: 'senioren' })
    const speler = await maak('players', { name: `Lid ${S}`, team, club: van, shirtNumber: 4, birthDate: '2000-01-01' })
    const factuur = await maak('facturen', { club: van, status: 'verstuurd', totaal: 20, omschrijving: 'x', nummer: `T-${S}`, ogm: `${S}`, seizoen: '2026-2027', lijnen: [] })
    const lid = await maak('lidmaatschappen', { club: van, player: speler, seizoen: '2026-2027', vanaf: '2026-08-01', sleutel: `2026-2027:${speler}:${van}` })
    await maak('club-lidgeld', { club: van, open: true, rekeninghouder: 'Dubbel' })
    await maak('club-lidgeld', { club: naar, open: false, rekeninghouder: 'Echt' })
    const t = (n: number) => `${S}${n}`.padEnd(32, 'x')
    for (const [i, [club, wie, status]] of ([[van, 'an', 'uit'], [naar, 'an', 'actief'], [van, 'bo', 'actief']] as const).entries()) await maak('nieuwsbrief-abonnees', { club, email: `${wie}-${S}@x.be`, status, bron: 'site', sinds: new Date().toISOString(), token: t(i), sleutel: `${club}:${wie}-${S}@x.be` })
    const bestelling = await maak('bestellingen', { club: van, naam: 'An', email: 'an@x.be', levering: 'afhalen', lijnen: [], totaal: 5, status: 'nieuw' })

    expect(await post('club', { fromClubId: van, intoClubId: naar })).toBe(403)
    expect(await post('fed', { fromClubId: van, intoClubId: 99_999_999 })).toBe(404)
    expect(await clubInGebruik(payload, van)).toBe(true)
    expect(await post('fed', { fromClubId: van, intoClubId: naar })).toBe(200)

    const heeft = async (collection: CollectionSlug, id: number) => {
      const d = (await payload.findByID({ collection, id, depth: 0, overrideAccess: true })) as unknown as Record<string, unknown>
      expect(d.club, collection).toBe(naar)
      return d
    }
    await heeft('teams', team)
    expect(await heeft('players', speler)).toMatchObject({ team })
    expect(await heeft('facturen', factuur)).toMatchObject({ status: 'verstuurd', nummer: `T-${S}`, totaal: 20 })
    expect(await heeft('lidmaatschappen', lid)).toMatchObject({ sleutel: `2026-2027:${speler}:${naar}` })
    await heeft('bestellingen', bestelling)
    const vind = async (collection: CollectionSlug) => (await payload.find({ collection, where: { club: { equals: naar } }, sort: 'id', depth: 0, overrideAccess: true })).docs as unknown as Record<string, unknown>[]
    expect((await vind('club-lidgeld')).map((d) => d.rekeninghouder)).toEqual(['Echt'])
    // Wie bij de dubbele club uitschreef, blijft uitgeschreven; een ander adres verhuist mee.
    expect((await vind('nieuwsbrief-abonnees')).map((d) => [String(d.sleutel).replace(`-${S}@x.be`, ''), d.status])).toEqual([[`${naar}:an`, 'uit'], [`${naar}:bo`, 'actief']])
    expect(await payload.findByID({ collection: 'clubs', id: van, disableErrors: true, overrideAccess: true })).toBeNull()
  })
})
