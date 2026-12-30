// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))

import { GET as fotoGet } from '@/app/api/berichten/foto/route'
import { GET as hetStream } from '@/app/api/berichten/stream/route'
import { GET, POST } from '@/app/api/berichten/route'
import { persoonlijkeBijzakenWissen } from '@/lib/account-opruimen'
import { fotoLezen } from '@/lib/bericht-foto'
import { belangrijkVoorMij, leef, ongelezen, openGesprek, overzicht, startMetLid, stuur, wieLas, zoek } from '@/lib/berichten'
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
    // Koos zelf een club, zonder ledenfiche: gewoon lid.
    await user('zelf', { roles: ['viewer'], club: id.clubA })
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

  it('belangrijk: ook wie dempte krijgt het, en je ziet wie het nog niet las', async () => {
    const g = `ploeg:${id.pA}`
    await doe('mama', { g, actie: 'demp', aan: true })
    expect((await doe('mama', { g, actie: 'stuur', tekst: 'x', belangrijk: true })).status).toBe(403)
    const tekst = `Bus vertrekt om 8 u ${S}`
    const b = (await doe('coachA', { g, actie: 'stuur', tekst, belangrijk: true })).id!
    await vi.waitFor(async () => expect((await payload.count({ collection: 'meldingen', where: { and: [{ user: { equals: u('mama').id } }, { tekst: { contains: tekst } }] }, overrideAccess: true })).totalDocs).toBe(1), 5000)
    expect((await belangrijkVoorMij(payload, u('mama'))).map((x) => x.id)).toEqual([b])
    expect(await belangrijkVoorMij(payload, u('coachA'))).toEqual([])
    // Openen is niet genoeg: pas een tik telt.
    await doe('mama', { g, actie: 'gelezen', tot: b })
    expect((await wieLas(payload, u('coachA'), g, b))!.gelezen).toEqual([])
    expect((await doe('mama', { g, actie: 'las', bericht: b })).status).toBe(200)
    expect((await doe('mama', { g, actie: 'las', bericht: b })).status).toBe(200)
    const las = (await wieLas(payload, u('coachA'), g, b))!
    expect(las.gelezen.map((p) => p.id)).toEqual([u('mama').id])
    expect(las.niet.map((p) => p.id).sort()).toEqual([u('kind').id, u('wees').id].sort())
    expect(await belangrijkVoorMij(payload, u('mama'))).toEqual([])
    expect(await wieLas(payload, u('mama'), g, b)).toBeNull()
    expect((await doe('mama', { g, actie: 'herinner', bericht: b })).status).toBe(404)
    expect((await doe('coachA', { g, actie: 'herinner', bericht: b })).status).toBe(200)
    expect((await doe('coachA', { g, actie: 'herinner', bericht: b })).status).toBe(409)
  })

  it('poll en emoji: één stem per persoon, nog eens tikken haalt weg', async () => {
    const g = `ploeg:${id.pA}`
    expect((await doe('coachA', { g, actie: 'stuur', tekst: 'Wanneer?', poll: ['Vrijdag', ' Vrijdag '] })).status).toBe(400)
    const b = (await doe('coachA', { g, actie: 'stuur', tekst: 'Wanneer?', poll: ['Vrijdag', 'Zaterdag', ''] })).id!
    const zie = async (n: string) => (await openGesprek(payload, u(n), g))!.berichten.find((x) => x.id === b)!
    expect((await doe('mama', { g, actie: 'stem', bericht: b, waarde: 2 })).status).toBe(400)
    await Promise.all([doe('mama', { g, actie: 'stem', bericht: b, waarde: 0 }), doe('kind', { g, actie: 'stem', bericht: b, waarde: 1 })])
    await doe('mama', { g, actie: 'stem', bericht: b, waarde: 1 })
    expect((await zie('mama')).poll).toEqual({ opties: [{ tekst: 'Vrijdag', n: 0 }, { tekst: 'Zaterdag', n: 2 }], mijn: 1 })
    await doe('mama', { g, actie: 'stem', bericht: b, waarde: 1 })
    expect((await zie('mama')).poll!.mijn).toBeNull()
    expect((await doe('mama', { g, actie: 'emoji', bericht: b, waarde: 'X' })).status).toBe(400)
    expect((await doe('fan', { g, actie: 'emoji', bericht: b, waarde: '👍' })).status).toBe(404)
    await doe('mama', { g, actie: 'emoji', bericht: b, waarde: '👍' })
    expect((await zie('kind')).emoji).toEqual([{ e: '👍', n: 1, ik: false }])
  })

  it('foto: verkleind, enkel voor wie erbij hoort, en weg met het bericht', async () => {
    const g = `ploeg:${id.pA}`
    const post = async (inhoud: Uint8Array) => {
      const f = new FormData()
      f.set('g', g)
      f.set('tekst', '')
      f.set('foto', new File([inhoud as BlobPart], 'x.jpg', { type: 'image/jpeg' }))
      const r = await POST(new Request('http://localhost/api', { method: 'POST', headers: { authorization: 'mama' }, body: f }))
      return { status: r.status, ...((await r.json()) as { id?: number }) }
    }
    expect((await post(new TextEncoder().encode('<script>'))).status).toBe(400)
    const echt = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#0af' } }).withExif({ IFD0: { Copyright: 'geheim' } }).jpeg().toBuffer()
    const r = await post(new Uint8Array(echt))
    expect(r.status).toBe(200)
    const haal = (n: string, etag = '') => fotoGet(new Request(`http://localhost/api?g=${encodeURIComponent(g)}&id=${r.id}`, { headers: { authorization: n, 'if-none-match': etag } }))
    const goed = await haal('kind')
    const meta = await sharp(Buffer.from(await goed.arrayBuffer())).metadata()
    expect([goed.status, meta.format, meta.width, meta.exif]).toEqual([200, 'webp', 1600, undefined])
    expect((await haal('fan')).status).toBe(404)
    const etag = goed.headers.get('etag')!
    expect([(await haal('kind', etag)).status, (await haal('fan', etag)).status]).toEqual([304, 404])
    expect((await haal('niemand')).status).toBe(401)
    const naam = (await payload.findByID({ collection: 'chat-berichten', id: r.id!, overrideAccess: true })).foto
    expect(await fotoLezen(naam)).not.toBeNull()
    await doe('mama', { g, actie: 'wis', bericht: r.id })
    expect(await fotoLezen(naam)).toBeNull()
    expect((await haal('kind')).status).toBe(404)
  })

  it('enkel lezen: de begeleiding schrijft, de rest reageert', async () => {
    const g = `ploeg:${id.pA}`
    expect((await doe('mama', { g, actie: 'slot', aan: true })).status).toBe(403)
    await doe('coachA', { g, actie: 'slot', aan: true })
    expect((await doe('mama', { g, actie: 'stuur', tekst: 'x' })).status).toBe(403)
    expect((await openGesprek(payload, u('mama'), g))!).toMatchObject({ schrijven: false, slot: true })
    const b = (await doe('coachA', { g, actie: 'stuur', tekst: 'Enkel ik' })).id!
    expect((await doe('mama', { g, actie: 'emoji', bericht: b, waarde: '👏' })).status).toBe(200)
    await doe('coachA', { g, actie: 'slot', aan: false })
    expect((await doe('mama', { g, actie: 'stuur', tekst: 'Terug' })).status).toBe(200)
  })

  it('helpers: wie zich opgaf (of de ouder) en de staf', async () => {
    const g = `helpt:${id.clubA}:bar`
    expect(await sleutels('staf')).not.toContain(g)
    await payload.update({ collection: 'players', id: id.sKind, data: { helpt: ['bar'] }, overrideAccess: true })
    expect(await sleutels('mama')).toContain(g)
    expect(await sleutels('staf')).toContain(g)
    for (const n of ['wees', 'groot', 'fed']) expect(await sleutels(n)).not.toContain(g)
    expect((await openGesprek(payload, u('staf'), g))!.leden.map((p) => p.id)).toEqual(expect.arrayContaining([u('mama').id, u('kind').id]))
    expect((await doe('staf', { g, actie: 'stuur', tekst: 'Wie staat zaterdag aan de bar?' })).status).toBe(200)
  })

  it('wie zelf een club koos, leest mee en bereikt geen personen', async () => {
    expect((await payload.findByID({ collection: 'users', id: u('zelf').id as number, depth: 0, overrideAccess: true })).roles).toEqual(['club-lid'])
    expect(new Set(await sleutels('zelf'))).toEqual(new Set(['allen', `club:${id.clubA}`]))
    const g = `club:${id.clubA}`
    const voor = await ongelezen(payload, u('zelf'))
    expect((await doe('staf', { g, actie: 'stuur', tekst: 'Zaterdag eetfestijn' })).status).toBe(200)
    expect(await ongelezen(payload, u('zelf'))).toBe(voor + 1)
    const open = (await openGesprek(payload, u('zelf'), g))!
    expect([open.schrijven, open.leden, open.berichten.at(-1)!.tekst]).toEqual([false, [], 'Zaterdag eetfestijn'])
    expect((await openGesprek(payload, u('staf'), g))!.leden.find((p) => p.id === u('zelf').id)?.rol).toBe('Lid')
    expect(await lees('zelf', `ploeg:${id.pA}`)).toBe(404)
    // Geen personen zoeken of schrijven, en ook zelf niet te vinden: ook niet door een kind of door de coach.
    expect((await zoek(payload, u('zelf'), String(S))).mensen).toEqual([])
    for (const n of ['kind', 'coachA', 'mama']) {
      expect((await doe('zelf', { actie: 'start', wie: [u(n).id] })).status).toBe(403)
      expect((await doe(n, { actie: 'start', wie: [u('zelf').id] })).status).toBe(404)
      expect((await zoek(payload, u(n), String(S))).mensen.map((p) => p.id)).not.toContain(u('zelf').id)
    }
  })

  it('zonder zoeken: iedereen van je ploeg en je club, niemand van een andere', async () => {
    const zie = async (n: string) => new Map((await zoek(payload, u(n), '', true)).mensen.map((p) => [p.id, p.bij]))
    const kind = await zie('kind')
    expect(kind.get(u('coachA').id)).toBe('ploeg')
    expect(kind.get(u('mama').id)).toBe('ploeg')
    expect(kind.get(u('staf').id)).toBe('club')
    for (const n of ['groot', 'coachB', 'zelf', 'fan']) expect(kind.has(u(n).id), n).toBe(false)
    // Een gewoon lid hangt aan een ploeg, maar speelt er niet: hij hoort bij de club.
    expect(kind.get(u('gewoon').id)).toBe('club')
    expect((await zie('zelf')).size).toBe(0)
    expect([...(await zie('groot')).keys()]).not.toContain(u('kind').id)
    // Zonder "alles" blijft het enkel wie online is.
    expect((await zoek(payload, u('kind'), '')).mensen.map((p) => p.id)).not.toContain(u('staf').id)
  })

  it('vanaf een ledenfiche: het kind met zijn ouder, en zonder login een duidelijke zin', async () => {
    const r = await startMetLid(payload, u('coachA'), id.sKind)
    if (!r.ok) throw new Error(r.error)
    expect((await openGesprek(payload, u('mama'), r.sleutel))?.leden.map((p) => p.id).sort()).toEqual([u('coachA').id, u('kind').id, u('mama').id].sort())
    expect(await startMetLid(payload, u('coachB'), id.sKind)).toMatchObject({ ok: false, status: 404 })
    const los = Number((await payload.create({ collection: 'players', data: { name: `los ${S}`, team: id.pA, birthDate: '1990-01-01', shirtNumber: 77 } as never, overrideAccess: true })).id)
    expect(await startMetLid(payload, u('coachA'), los)).toMatchObject({ ok: false, error: expect.stringContaining('geen login') })
  })

  it('een ouder die een andere club aanduidt, vindt daar geen kinderen', async () => {
    // groot hoort volgens zijn fiche bij club B; het veld club kan hij zelf wijzigen.
    const los = { ...u('groot'), club: id.clubA }
    await payload.update({ collection: 'users', id: u('groot').id as number, data: { club: id.clubA }, overrideAccess: true })
    expect((await zoek(payload, los as never, String(S))).mensen.map((p) => p.id)).not.toContain(u('kind').id)
    await payload.update({ collection: 'users', id: u('groot').id as number, data: { club: id.clubB }, overrideAccess: true })
  })

  it('een account weg: zijn berichten ook, het gesprek blijft', async () => {
    await persoonlijkeBijzakenWissen(payload, u('coachA').id)
    await payload.delete({ collection: 'users', id: u('coachA').id, overrideAccess: true })
    const g = `ploeg:${id.pA}`
    expect((await openGesprek(payload, u('mama'), g))!.berichten.every((b) => b.wie !== u('coachA').id)).toBe(true)
    expect((await overzicht(payload, u('mama'))).length).toBeGreaterThan(0)
    await payload.delete({ collection: 'clubs', id: id.clubA, overrideAccess: true })
    expect((await payload.count({ collection: 'chats', where: { sleutel: { in: [g, `club:${id.clubA}`, `staf:${id.clubA}`, `helpt:${id.clubA}:bar`] } }, overrideAccess: true })).totalDocs).toBe(0)
  })
})
