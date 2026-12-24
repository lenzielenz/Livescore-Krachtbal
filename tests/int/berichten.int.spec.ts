// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { GET as hetStream } from '@/app/api/berichten/stream/route'
import { GET, POST } from '@/app/api/berichten/route'
import { persoonlijkeBijzakenWissen } from '@/lib/account-opruimen'
import { leef, ongelezen, openGesprek, overzicht, stuur, zoek } from '@/lib/berichten'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const id: Record<string, number> = {}
const u = (n: string) => wie.users[n]
const doe = async (als: string | null, body: unknown) => {
  const r = await POST(new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(als ? { authorization: als } : {}) }, body: JSON.stringify(body) }))
  return { status: r.status, ...((await r.json()) as { error?: string; sleutel?: string; id?: number }) }
}
const lees = async (als: string, g: string) => (await GET(new Request(`http://localhost/api?g=${encodeURIComponent(g)}`, { headers: { authorization: als } }))).status
const sleutels = async (n: string) => (await overzicht(payload, u(n))).map((g) => g.sleutel)

describe('berichten', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })).id)
    ;[id.clubA, id.clubB] = [await club('A'), await club('B')]
    const ploeg = async (n: string, c: number) => Number((await payload.create({ collection: 'teams', data: { name: `${n} ${S}`, club: c, category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    ;[id.pA, id.pB] = [await ploeg('PA', id.clubA), await ploeg('PB', id.clubB)]
    const jaar = new Date().getFullYear()
    const speler = async (n: string, team: number, leeftijd: number) => Number((await payload.create({ collection: 'players', data: { name: `${n} ${S}`, team, birthDate: `${jaar - leeftijd}-01-01`, actief: true, shirtNumber: leeftijd } as never, overrideAccess: true })).id)
    id.sKind = await speler('kind', id.pA, 10)
    id.sWees = await speler('wees', id.pA, 11)
    id.sGroot = await speler('groot', id.pB, 25)
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@chat.be`, password: 'geheim123', name: `${n} ${S}`, ...data } as never, depth: 0, overrideAccess: true })
      wie.users[n] = (await payload.findByID({ collection: 'users', id: d.id, depth: 0, overrideAccess: true })) as never
    }
    await user('fed', { roles: ['admin'] })
    await user('staf', { roles: ['club-beheerder'], club: id.clubA })
    await user('coachA', { roles: ['club-lid'], club: id.clubA, clubFuncties: ['coach'], functieTeams: [id.pA] })
    await user('coachB', { roles: ['club-lid'], club: id.clubB, clubFuncties: ['coach'], functieTeams: [id.pB] })
    await user('kind', { roles: ['club-lid'], club: id.clubA, player: id.sKind })
    await user('wees', { roles: ['club-lid'], club: id.clubA, player: id.sWees })
    await user('mama', { roles: ['viewer'], kinderen: [id.sKind] })
    await user('groot', { roles: ['club-lid'], club: id.clubB, player: id.sGroot })
    await user('fan', { roles: ['viewer'] })
    await user('verdeler', { roles: ['viewer'] })
    await payload.create({ collection: 'function-grants', data: { user: wie.users.verdeler.id, functie: 'beheer/scheidsrechters' }, overrideAccess: true })
    // Een gewoon lid: hoort bij de club, speelt niet mee in de ploeg.
    const gewoon = await speler('gewoon', id.pA, 40)
    await payload.update({ collection: 'players', id: gewoon, data: { soortLid: 'lid' }, overrideAccess: true })
    await user('gewoon', { roles: ['club-lid'], club: id.clubA, player: gewoon })
  }, 90_000)

  it('iedereen ziet enkel de gesprekken waar hij bij hoort', async () => {
    expect(await sleutels('fan')).toEqual([])
    expect(new Set(await sleutels('verdeler'))).toEqual(new Set(['allen', 'scheids']))
    expect(new Set(await sleutels('gewoon'))).toEqual(new Set(['allen', `club:${id.clubA}`]))
    expect((await openGesprek(payload, u('staf'), `ploeg:${id.pA}`))!.leden.map((p) => p.id)).not.toContain(u('gewoon').id)
    expect((await openGesprek(payload, u('verdeler'), 'scheids'))!.leden.map((p) => p.id)).toContain(u('verdeler').id)
    expect(new Set(await sleutels('mama'))).toEqual(new Set(['allen', `club:${id.clubA}`, `ploeg:${id.pA}`]))
    expect(new Set(await sleutels('coachA'))).toEqual(new Set(['allen', `club:${id.clubA}`, `staf:${id.clubA}`, `ploeg:${id.pA}`]))
    expect(await sleutels('fed')).toEqual(expect.arrayContaining(['federatie', 'clubs', 'scheids', 'allen']))
    for (const n of ['coachB', 'groot', 'fan', 'fed']) {
      expect(await lees(n, `ploeg:${id.pA}`)).toBe(404)
      expect((await doe(n, { g: `ploeg:${id.pA}`, actie: 'stuur', tekst: 'x' })).status).toBe(404)
    }
    expect((await doe(null, { actie: 'start', wie: [1] })).status).toBe(401)
    expect((await doe('fan', { actie: 'start', wie: [u('coachA').id] })).status).toBe(403)
  })

  it('ploeggesprek: sturen, nieuw, gelezen; de staf kijkt mee zonder bolletje', async () => {
    const g = `ploeg:${id.pA}`
    expect((await doe('coachA', { g, actie: 'stuur', tekst: '  Training om 18 u  ' })).status).toBe(200)
    expect(await ongelezen(payload, u('mama'))).toBe(1)
    expect(await ongelezen(payload, u('kind'))).toBe(1)
    expect(await ongelezen(payload, u('coachA'))).toBe(0)
    expect(await ongelezen(payload, u('staf'))).toBe(0)
    const open = (await openGesprek(payload, u('mama'), g))!
    expect(open.berichten.map((b) => b.tekst)).toEqual(['Training om 18 u'])
    expect(open.leden.map((p) => p.id)).toEqual(expect.arrayContaining(['coachA', 'kind', 'mama', 'staf'].map((n) => u(n).id)))
    expect(open.leden.map((p) => p.id)).not.toContain(u('fan').id)
    await doe('mama', { g, actie: 'gelezen', tot: open.berichten[0].id })
    expect(await ongelezen(payload, u('mama'))).toBe(0)
    expect((await doe('mama', { g, actie: 'stuur', tekst: ' ' })).status).toBe(400)
  })

  it('aankondigingen: iedereen leest, enkel wie mag schrijft', async () => {
    expect((await doe('coachA', { g: 'allen', actie: 'stuur', tekst: 'x' })).status).toBe(403)
    expect((await doe('fed', { g: 'allen', actie: 'stuur', tekst: 'Prettige feesten' })).status).toBe(200)
    expect((await doe('mama', { g: `club:${id.clubA}`, actie: 'stuur', tekst: 'x' })).status).toBe(403)
    const open = (await openGesprek(payload, u('mama'), 'allen'))!
    expect(open.berichten.at(-1)!.tekst).toBe('Prettige feesten')
    // De ledenlijst van zo'n groot gesprek is niet voor iedereen.
    expect(open.leden).toEqual([])
  })

  it('een kind nooit alleen met een volwassene, en buiten de club onvindbaar', async () => {
    const r = await doe('coachA', { actie: 'start', wie: [u('kind').id] })
    expect(r.status).toBe(200)
    expect((await openGesprek(payload, u('mama'), r.sleutel!))!.leden).toHaveLength(3)
    expect((await doe('coachA', { actie: 'start', wie: [u('wees').id] })).error).toContain('geen ouder')
    expect((await doe('coachB', { actie: 'start', wie: [u('kind').id] })).status).toBe(404)
    expect((await doe('kind', { actie: 'start', wie: [u('coachB').id] })).status).toBe(404)
    expect((await zoek(payload, u('coachB'), String(S))).mensen.map((p) => p.id)).not.toContain(u('kind').id)
    expect((await zoek(payload, u('kind'), String(S))).mensen.map((p) => p.id)).not.toContain(u('groot').id)
    // Ook niet via een groep.
    expect((await doe('coachB', { actie: 'start', wie: [u('coachA').id, u('kind').id], naam: 'x' })).status).toBe(404)
    // Het gezin onder elkaar mag gewoon.
    expect((await openGesprek(payload, u('kind'), (await doe('mama', { actie: 'start', wie: [u('kind').id] })).sleutel!))!.leden).toHaveLength(2)
  })

  it('direct: maar één gesprek per twee, blokkeren stopt het', async () => {
    const [a, b] = await Promise.all([doe('coachA', { actie: 'start', wie: [u('coachB').id] }), doe('coachB', { actie: 'start', wie: [u('coachA').id] })])
    expect(a.sleutel).toBe(b.sleutel)
    expect(await lees('groot', a.sleutel!)).toBe(404)
    expect(await lees('fed', a.sleutel!)).toBe(404)
    expect((await doe('coachA', { g: a.sleutel, actie: 'stuur', tekst: 'Hoi' })).status).toBe(200)
    await doe('coachB', { g: a.sleutel, actie: 'blok', aan: true })
    expect((await doe('coachA', { g: a.sleutel, actie: 'stuur', tekst: 'Hallo?' })).status).toBe(403)
  })

  it('ploeg tegen ploeg: enkel de begeleiding', async () => {
    const r = await doe('coachA', { actie: 'ploeg', ploeg: id.pB })
    expect(r.sleutel).toBe(`tussen:${Math.min(id.pA, id.pB)}-${Math.max(id.pA, id.pB)}`)
    await doe('coachA', { g: r.sleutel, actie: 'stuur', tekst: 'Kunnen we een uur vroeger?' })
    expect(await sleutels('coachB')).toContain(r.sleutel)
    expect((await openGesprek(payload, u('coachB'), r.sleutel!))!.leden.map((p) => p.id).sort()).toEqual([u('coachA').id, u('coachB').id].sort())
    expect(await lees('groot', r.sleutel!)).toBe(404)
    expect((await doe('mama', { actie: 'ploeg', ploeg: id.pB })).status).toBe(403)
  })

  it('wissen en melden', async () => {
    const g = `ploeg:${id.pA}`
    const b = (await doe('mama', { g, actie: 'stuur', tekst: `Foutje ${S}` })).id!
    expect((await doe('kind', { g, actie: 'wis', bericht: b })).status).toBe(403)
    // Een bericht uit een ander gesprek raak je zo niet.
    expect((await doe('coachB', { g: `ploeg:${id.pB}`, actie: 'wis', bericht: b })).status).toBe(404)
    expect((await doe('kind', { g, actie: 'meld', bericht: b })).status).toBe(200)
    expect((await payload.count({ collection: 'meldingen', where: { tekst: { like: `Foutje ${S}` } }, overrideAccess: true })).totalDocs).toBeGreaterThan(0)
    expect((await doe('coachA', { g, actie: 'wis', bericht: b })).status).toBe(200)
    expect((await openGesprek(payload, u('kind'), g))!.berichten.at(-1)).toMatchObject({ weg: true, tekst: '' })
  })

  it('online: na een teken van leven, niet als je onzichtbaar bent, en niet na een tijd', async () => {
    const online = async () => (await zoek(payload, u('coachA'), '')).mensen.map((p) => p.id)
    await leef(payload, u('coachB').id)
    expect(await online()).toEqual([u('coachB').id])
    await leef(payload, u('coachB').id, true)
    expect(await online()).toEqual([])
    await leef(payload, u('coachB').id, false, Date.now() - 10 * 60_000)
    expect(await online()).toEqual([])
  })

  it('gelijktijdig sturen verliest niets; de stream is enkel voor leden', async () => {
    const g = `staf:${id.clubA}`
    await Promise.all(Array.from({ length: 6 }, (_, i) => stuur(payload, u(i % 2 ? 'staf' : 'coachA'), g, `b${i}`)))
    const o = (await openGesprek(payload, u('staf'), g))!
    expect(o.berichten).toHaveLength(6)
    const doc = (await payload.find({ collection: 'chats', where: { sleutel: { equals: g } }, overrideAccess: true })).docs
    expect(doc).toHaveLength(1)
    expect(doc[0].laatste).toBe(o.berichten.at(-1)!.id)
    expect((await hetStream(new Request(`http://localhost/api?g=${g}`, { headers: { authorization: 'mama' } }))).status).toBe(404)
  })

  it('een account weg: zijn berichten ook, het gesprek blijft', async () => {
    await persoonlijkeBijzakenWissen(payload, u('coachA').id)
    await payload.delete({ collection: 'users', id: u('coachA').id, overrideAccess: true })
    const g = `ploeg:${id.pA}`
    expect((await openGesprek(payload, u('mama'), g))!.berichten.every((b) => b.wie !== u('coachA').id)).toBe(true)
    expect((await overzicht(payload, u('mama'))).length).toBeGreaterThan(0)
    await payload.delete({ collection: 'clubs', id: id.clubA, overrideAccess: true })
    expect((await payload.count({ collection: 'chats', where: { sleutel: { in: [g, `club:${id.clubA}`, `staf:${id.clubA}`] } }, overrideAccess: true })).totalDocs).toBe(0)
  })
})
