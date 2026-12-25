// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { POST } from '@/app/api/verlengen/route'
import { dateStrBE, shiftDateStr } from '@/lib/datetime'
import { instellingenBewaren, lidgeldMaken, clubLidgelden } from '@/lib/lidgeld-server'
import { huidigSeizoen } from '@/lib/uitlening'
import { clubBeeld, mijnVerlengingen, verlengHerinneringen } from '@/lib/verlengen'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const id: Record<string, number> = {}
const TEGEN = shiftDateStr(dateStrBE(), 20)
let seizoen = ''
const doe = async (als: string | null, body: unknown) => {
  const r = await POST(new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(als ? { authorization: als } : {}) }, body: JSON.stringify(body) }))
  return { status: r.status, ...((await r.json()) as { error?: string; verwittigd?: number }) }
}
const meldingen = async (n: string) => (await payload.find({ collection: 'meldingen', where: { user: { equals: wie.users[n].id } }, limit: 50, overrideAccess: true })).docs.filter((m) => m.titel.includes('Blijft')).length

describe('blijf je?', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    seizoen = (await huidigSeizoen(payload)).label
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    ;[id.club, id.ander] = [await club('Blijf'), await club('Ander')]
    id.team = Number((await payload.create({ collection: 'teams', data: { name: `T ${S}`, club: id.club, category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    const speler = async (n: string, nr: number, jaar: number) => Number((await payload.create({ collection: 'players', data: { name: `${n} ${S}`, voornaam: n, achternaam: String(S), team: id.team, shirtNumber: nr, birthDate: `${new Date().getFullYear() - jaar}-01-01`, telefoon: '0470111111', actief: true } as never, overrideAccess: true })).id)
    id.kind = await speler('Kind', 1, 10)
    id.stopper = await speler('Stopper', 2, 11)
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@blijf.be`, password: 'geheim123', name: n, ...data } as never, overrideAccess: true })
      wie.users[n] = (await payload.findByID({ collection: 'users', id: d.id, depth: 0, overrideAccess: true })) as never
    }
    await user('admin', { roles: ['admin'] })
    await user('staf', { roles: ['club-beheerder'], club: id.club })
    await user('vreemd', { roles: ['club-beheerder'], club: id.ander })
    await user('mama', { roles: ['viewer'], kinderen: [id.kind] })
    await user('kind', { roles: ['club-lid'], club: id.club, player: id.kind })
  }, 90_000)

  it('de club stelt de vraag, één keer', async () => {
    expect((await doe('mama', { actie: 'vraag', seizoen, tegen: TEGEN })).status).toBe(403)
    expect((await doe('staf', { actie: 'vraag', seizoen: '1999-2000', tegen: TEGEN })).status).toBe(400)
    expect((await doe('staf', { actie: 'vraag', seizoen, tegen: '2027-02-31' })).status).toBe(400)
    expect(await mijnVerlengingen(payload, wie.users.mama)).toEqual([])
    expect(await doe('staf', { actie: 'vraag', seizoen, tegen: TEGEN })).toMatchObject({ status: 200, verwittigd: 1 })
    // Enkel de datum anders: niemand krijgt het opnieuw.
    expect(await doe('staf', { actie: 'vraag', seizoen, tegen: shiftDateStr(TEGEN, 1) })).toMatchObject({ verwittigd: 0 })
    expect(await meldingen('mama')).toBe(1)
    expect(await mijnVerlengingen(payload, wie.users.mama)).toMatchObject([{ playerId: id.kind, naam: 'Kind', antwoord: null, telefoon: '0470111111' }])
  })

  it('de ouder antwoordt, niet het kind en niet een andere club', async () => {
    for (const n of ['vreemd', 'admin']) expect((await doe(n, { playerId: id.kind, antwoord: 'nee' })).status).toBe(404)
    expect((await doe('kind', { playerId: id.kind, antwoord: 'ja' })).status).toBe(403)
    expect((await doe('mama', { playerId: id.stopper, antwoord: 'ja' })).status).toBe(404)
    await Promise.all([doe('mama', { playerId: id.kind, antwoord: 'ja' }), doe('mama', { playerId: id.kind, antwoord: 'ja' })])
    expect((await doe('mama', { playerId: id.kind, antwoord: 'ja', telefoon: '1' })).status).toBe(400)
    expect((await doe('mama', { playerId: id.kind, antwoord: 'ja', telefoon: '', straat: 'Dorp 5', helpt: ['bar', 'x'], nota: 'zondag' })).status).toBe(200)
    const p = await payload.findByID({ collection: 'players', id: id.kind, depth: 0, overrideAccess: true })
    // Leeg gelaten wist niets.
    expect(p).toMatchObject({ telefoon: '0470111111', straat: 'Dorp 5', helpt: ['bar'], helptNota: 'zondag' })
    expect((await payload.count({ collection: 'lid-verlengingen', where: { player: { equals: id.kind } }, overrideAccess: true })).totalDocs).toBe(1)
  })

  it('de staf vult in voor wie belt; wie stopt krijgt geen lidgeld', async () => {
    expect((await doe('staf', { playerId: id.stopper, antwoord: 'nee' })).status).toBe(200)
    const b = await clubBeeld(payload, id.club)
    expect(Object.fromEntries(b.leden.map((l) => [l.id, l.antwoord]))).toEqual({ [id.kind]: 'ja', [id.stopper]: 'nee' })
    await instellingenBewaren(payload, id.club, { iban: 'BE68 5390 0754 7034', rekeninghouder: 'X', schijven: 1, binnenDagen: 14, tarieven: { U10: 50, U12: 50, U14: 50 }, toeslagen: [{ na: TEGEN, bedrag: 10 }] })
    // De instellingen bewaren laat de open vraag staan.
    expect((await clubBeeld(payload, id.club)).vraag).not.toBeNull()
    expect(await lidgeldMaken(payload, id.club)).toMatchObject({ gemaakt: 1 })
    expect((await clubLidgelden(payload, id.club, seizoen)).map((r) => r.playerId)).toEqual([id.kind])
  })

  it('herinnert enkel wie nog niets zei, en één keer; na stop is de vraag weg', async () => {
    await payload.delete({ collection: 'lid-verlengingen', where: { player: { equals: id.kind } }, overrideAccess: true })
    const vlakVoor = new Date(`${shiftDateStr(TEGEN, -3)}T10:00:00Z`)
    expect(await verlengHerinneringen(payload)).toBe(0)
    await verlengHerinneringen(payload, vlakVoor)
    await verlengHerinneringen(payload, vlakVoor)
    expect(await meldingen('mama')).toBe(2)
    await doe('staf', { actie: 'stop' })
    expect(await mijnVerlengingen(payload, wie.users.mama)).toEqual([])
    expect((await doe('mama', { playerId: id.kind, antwoord: 'ja' })).status).toBe(409)
  })
})
