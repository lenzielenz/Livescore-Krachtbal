// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const wie = vi.hoisted(() => ({ users: {} as Record<string, { id: number }> }))
vi.mock('@/lib/api-auth', async (origineel) => ({
  ...(await origineel<Record<string, unknown>>()),
  authUser: async (_p: unknown, req: Request) => wie.users[req.headers.get('authorization') ?? ''] ?? null,
}))
vi.mock('@/lib/sse-hub', async (origineel) => ({ ...(await origineel<Record<string, unknown>>()), rateLimit: () => true }))

import { POST as lezer } from '@/app/api/nieuwsbrief/route'
import { GET as uitGet, POST as uitPost } from '@/app/api/nieuwsbrief/uit/route'
import { POST as abonnees } from '@/app/api/redactie/abonnees/route'
import { POST as nieuwsRoute } from '@/app/api/redactie/nieuws/route'
import { POST as redactie } from '@/app/api/redactie/nieuwsbrief/route'
import { GET as voorbeeld } from '@/app/api/redactie/nieuwsbrief/voorbeeld/route'
import { persoonlijkeBijzakenWissen } from '@/lib/account-opruimen'
import { abonneeLijst, archief, type BriefBewerk, lijsten, nieuwsbrievenDagelijks } from '@/lib/nieuwsbrief-server'
import config from '@/payload.config'

let payload: Payload
const S = Date.now()
const kop = (als: string | null) => ({ host: 'k.be', 'x-forwarded-proto': 'https', ...(als ? { authorization: als } : {}) }) as Record<string, string>
const doe = async <T = Record<string, unknown>>(route: (r: Request) => Promise<Response>, als: string | null, body: unknown) => {
  const r = await route(new Request('https://k.be/api', { method: 'POST', headers: { 'Content-Type': 'application/json', ...kop(als) }, body: JSON.stringify(body) }))
  return { status: r.status, ...((await r.json()) as T & { error?: string }) }
}
const brief = (als: string | null, body: unknown) => doe<{ brief?: BriefBewerk | null }>(redactie, als, body)
const zie = async (als: string | null, id: number) => {
  const r = await voorbeeld(new Request(`https://k.be/api?id=${id}`, { headers: kop(als) }))
  return { status: r.status, html: await r.text() }
}
type Mail = { from: string; to: string[]; subject: string; html: string; text: string; reply_to?: string; headers: Record<string, string> }
/** Vervangt Resend: onthoudt elke partij, en antwoordt wat de test wil. */
function resend(antwoord: (mails: Mail[], n: number) => number = () => 200) {
  vi.stubEnv('RESEND_API_KEY', 're_test')
  const partijen: { mails: Mail[]; sleutel: string }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (!String(url).startsWith('https://api.resend.com/')) throw new Error(`onverwacht: ${String(url)}`)
    const b = JSON.parse(String(init!.body)) as Mail | Mail[]
    const mails = Array.isArray(b) ? b : [b]
    const status = antwoord(mails, partijen.length)
    partijen.push({ mails, sleutel: (init!.headers as Record<string, string>)['Idempotency-Key'] ?? '' })
    return new Response('{}', { status })
  })
  return partijen
}

describe('nieuws en nieuwsbrief', () => {
  let [clubA, clubB] = [0, 0]
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const collection of ['nieuwsbrieven', 'nieuwsbrief-abonnees'] as const) await payload.delete({ collection, where: { id: { exists: true } }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `${n} ${S}`, email: `${n}-club@x.be`, colorPrimary: '#c00000' }, overrideAccess: true })).id)
    clubA = await club('A')
    clubB = await club('B')
    for (const [n, rol, c] of [['fed', 'federatie', null], ['baas', 'club-beheerder', clubA], ['ander', 'club-beheerder', clubB], ['fan', 'viewer', clubA]] as const) {
      const u = await payload.create({ collection: 'users', data: { email: `${n}-${S}@nb.be`, password: 'geheim123', name: n, roles: [rol] as never, club: c }, overrideAccess: true })
      wie.users[n] = { id: Number(u.id), email: u.email, roles: [rol], club: c, collection: 'users' } as never
    }
  }, 90_000)
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  const bericht = async (als: string, v: Record<string, string>) => {
    const f = new FormData()
    for (const [k, x] of Object.entries(v)) f.set(k, x)
    return (await nieuwsRoute(new Request('https://k.be/api', { method: 'POST', headers: kop(als), body: f }))).status
  }
  const nieuws = async (titel: string) => (await payload.find({ collection: 'news', where: { title: { equals: `${titel} ${S}` } }, limit: 1, overrideAccess: true })).docs[0]

  it('nieuws: een club schrijft enkel voor haar club, ook via het beheerpaneel', async () => {
    const b = { actie: 'bewaar', tekst: 'Tekst', publiek: 'true' }
    expect(await bericht('fan', { ...b, titel: 'x' })).toBe(403)
    expect(await bericht('baas', { ...b, titel: `Van A ${S}` })).toBe(200)
    expect(await bericht('fed', { ...b, titel: `Federatie ${S}` })).toBe(200)
    expect(await bericht('fed', { ...b, titel: `Concept ${S}`, publiek: 'false' })).toBe(200)
    const [a, f] = [(await nieuws('Van A'))!, (await nieuws('Federatie'))!]
    expect((a.club as { id: number }).id).toBe(clubA)
    expect(f.club ?? null).toBeNull()
    expect(await bericht('ander', { ...b, id: String(a.id), titel: 'gekaapt' })).toBe(404)
    expect(await bericht('baas', { ...b, id: String(f.id), titel: 'gekaapt' })).toBe(404)
    expect(await bericht('baas', { actie: 'weg', id: String(f.id) })).toBe(404)
    const als = (n: string) => ({ overrideAccess: false as const, user: wie.users[n] as never })
    await expect(payload.update({ collection: 'news', id: f.id, data: { title: 'gekaapt' }, ...als('baas') })).rejects.toThrow()
    await expect(payload.create({ collection: 'news', data: { title: 'x', body: 'x', club: clubB }, ...als('baas') })).rejects.toThrow()
    expect((await payload.find({ collection: 'news', where: { title: { equals: `Concept ${S}` } }, ...als('baas') })).totalDocs).toBe(0)
    expect((await payload.find({ collection: 'news', where: { title: { equals: `Concept ${S}` } }, ...als('fed') })).totalDocs).toBe(1)
    // Bestanden: een supporter wist of vervangt geen clublogo.
    for (const n of ['fan', 'baas']) await expect(payload.delete({ collection: 'media', where: { id: { exists: true } }, ...als(n) })).rejects.toThrow()
    await expect(payload.create({ collection: 'media', data: { alt: 'x' }, ...als('fan') })).rejects.toThrow()
  })

  it('inschrijven: met je account meteen, anders pas na de klik in de mail', async () => {
    const nieuw = `Nieuw-${S}@Mail.be`
    expect((await doe(lezer, null, { email: nieuw, club: 0 })).status).toBe(503)
    expect(await doe(lezer, 'fan', { email: `fan-${S}@nb.be`, club: 0 })).toMatchObject({ status: 200, klaar: true })
    const post = resend()
    expect((await doe(lezer, null, { email: 'geen adres', club: 0 })).status).toBe(400)
    expect((await doe(lezer, null, { email: nieuw, club: clubA })).status).toBe(400)
    expect(await doe(lezer, null, { email: nieuw, club: 0 })).toMatchObject({ status: 200, klaar: false })
    // Nog eens vragen, of het adres van iemand anders: zelfde antwoord, geen nieuwe mail.
    expect(await doe(lezer, null, { email: nieuw, club: 0 })).toMatchObject({ status: 200, klaar: false })
    expect(await doe(lezer, null, { email: `fan-${S}@nb.be`, club: 0 })).toMatchObject({ status: 200, klaar: false })
    expect(post).toHaveLength(1)
    expect(post[0]!.mails[0]!.to).toEqual([nieuw.toLowerCase()])
    expect((await abonneeLijst(payload, null)).map((a) => a.email)).toEqual([`fan-${S}@nb.be`])
    const t = /bevestig\?t=([\w-]{32})/.exec(post[0]!.mails[0]!.html)![1]
    expect((await doe(lezer, null, { actie: 'bevestig', t: 'x'.repeat(32) })).status).toBe(404)
    expect((await doe(lezer, null, { actie: 'bevestig', t })).status).toBe(200)
    expect(await abonneeLijst(payload, null)).toHaveLength(2)
  })

  it('een lijst overnemen: enkel wie het zelf vroeg, en wie weg wou blijft weg', async () => {
    const tekst = 'a1@x.be; a2@x.be A1@x.be'
    expect((await doe(abonnees, 'fan', { van: 'club', actie: 'erbij', tekst, zelfGevraagd: true })).status).toBe(403)
    expect((await doe(abonnees, 'baas', { van: 'club', actie: 'erbij', tekst })).status).toBe(400)
    expect(await doe(abonnees, 'baas', { van: 'federatie', actie: 'erbij', tekst, zelfGevraagd: true })).toMatchObject({ status: 200, nieuw: 2 })
    // "federatie" van een clubbeheerder is altijd zijn eigen club.
    expect(await abonneeLijst(payload, null)).toHaveLength(2)
    const lijst = await abonneeLijst(payload, clubA)
    expect(lijst.map((a) => a.email)).toEqual(['a1@x.be', 'a2@x.be'])
    await doe(abonnees, 'ander', { van: 'club', actie: 'weg', id: lijst[0]!.id })
    expect(await abonneeLijst(payload, clubA)).toHaveLength(2)
    await doe(abonnees, 'baas', { van: 'club', actie: 'weg', id: lijst[0]!.id })
    expect(await doe(abonnees, 'baas', { van: 'club', actie: 'erbij', tekst, zelfGevraagd: true })).toMatchObject({ nieuw: 0 })
    expect((await abonneeLijst(payload, clubA)).map((a) => a.email)).toEqual(['a2@x.be'])
  })

  it('maken: het nieuws staat er al in; een ander ziet of raakt het concept niet', async () => {
    const b = (await brief('baas', { actie: 'maak', van: 'federatie' })).brief!
    expect(b).toMatchObject({ vanClub: true, status: 'concept', ontvangers: 1 })
    expect(b.blokken.map((x) => x.k)).toEqual(['tekst', 'nieuws', 'uitslagen', 'wedstrijden', 'agenda'])
    for (const n of ['ander', 'fed']) expect((await brief(n, { id: b.id, actie: 'weg' })).status).toBe(404)
    expect([(await zie('baas', b.id)).status, (await zie('fed', b.id)).status, (await zie(null, b.id)).status]).toEqual([200, 404, 404])
    expect((await zie('baas', b.id)).html).toContain(`Van A ${S}`)
    expect((await brief('baas', { id: b.id, actie: 'verstuur' })).status).toBe(503)
    expect(await lijsten(payload)).toHaveLength(1)
    expect((await brief('baas', { id: b.id, actie: 'weg' })).brief).toBeNull()
  })

  it('versturen: in partijen van 100, elk zijn eigen mail, en na een onderbreking gaat het verder zonder dubbels', async () => {
    const adressen = Array.from({ length: 230 }, (_, i) => `l${i}@lijst.be`)
    await doe(abonnees, 'fed', { van: 'federatie', actie: 'erbij', tekst: adressen.join('\n'), zelfGevraagd: true })
    const { id, blokken } = (await brief('fed', { actie: 'maak', van: 'federatie' })).brief!
    await brief('fed', { id, actie: 'bewaar', onderwerp: 'Winter', blokken: blokken.map((x) => (x.k === 'tekst' ? { ...x, t: 'Dag **allemaal**' } : x)) })

    // De tweede partij botst op de daglimiet.
    const eerst = resend((_, n) => (n === 1 ? 429 : 200))
    const stop = await brief('fed', { id, actie: 'verstuur' })
    expect(stop.status).toBe(502)
    expect(stop.error).toContain('daglimiet')
    expect(eerst.map((p) => p.mails.length)).toEqual([100, 100])
    vi.restoreAllMocks()

    // Aanpassen kan niet meer; de rest vertrekt met de dagelijkse taak, met dezelfde inhoud.
    expect((await brief('fed', { id, actie: 'bewaar', onderwerp: 'Anders', blokken: [] })).status).toBe(409)
    expect((await brief('fed', { id, actie: 'weg' })).status).toBe(409)
    const later = resend()
    expect(await nieuwsbrievenDagelijks(payload, 'https://k.be')).toBe(1)
    expect(later.map((p) => p.mails.length)).toEqual([100, 32])
    expect(later[0]!.sleutel).toBe(eerst[1]!.sleutel)
    const alle = [...eerst[0]!.mails, ...later.flatMap((p) => p.mails)]
    expect(new Set(alle.map((m) => m.to[0])).size).toBe(232)
    expect(alle).toHaveLength(232)
    const m = alle.find((x) => x.to[0] === 'l7@lijst.be')!
    expect(m).toMatchObject({ subject: 'Winter', reply_to: 'info@krachtbal.be' })
    expect(m.from).toMatch(/^Krachtbal \(KVKBF\) <[^<>]+>$/)
    expect(m.html).toContain('<strong>allemaal</strong>')
    expect(m.html + m.text).not.toContain('%%')
    expect((await brief('fed', { id, actie: 'verstuur' })).brief).toMatchObject({ status: 'klaar', aantal: 232 })
    expect(later).toHaveLength(2)

    // Uitschrijven met de knop in het mailprogramma; de link zelf volgen verandert nog niets.
    const url = m.headers['List-Unsubscribe']!.slice(1, -1)
    expect(m.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(uitGet(new Request(url)).status).toBe(303)
    expect((await abonneeLijst(payload, null)).some((a) => a.email === 'l7@lijst.be')).toBe(true)
    for (let i = 0; i < 2; i++) expect((await uitPost(new Request(url, { method: 'POST' }))).status).toBe(204)
    expect((await abonneeLijst(payload, null)).some((a) => a.email === 'l7@lijst.be')).toBe(false)

    // Iedereen leest het archief, met een link die niemand uitschrijft.
    const online = await zie(null, id)
    expect(online.status).toBe(200)
    expect(online.html).not.toMatch(/uit\?t=|%%/)
    expect((await archief(payload)).map((x) => x.id)).toEqual([id])
  }, 60_000)

  it('één fout adres houdt de rest niet tegen; twee keer tikken verstuurt één keer', async () => {
    await doe(abonnees, 'ander', { van: 'club', actie: 'erbij', tekst: 'goed1@x.be fout@x.be goed2@x.be', zelfGevraagd: true })
    const { id, blokken } = (await brief('ander', { actie: 'maak' })).brief!
    const post = resend((mails) => (mails.some((m) => m.to[0] === 'fout@x.be') ? 422 : 200))
    expect((await brief('ander', { id, actie: 'verstuur' })).status).toBe(409)
    await brief('ander', { id, actie: 'bewaar', onderwerp: 'B', blokken: [{ ...blokken[0], t: 'Dag' }] })
    const twee = await Promise.all([brief('ander', { id, actie: 'verstuur' }), brief('ander', { id, actie: 'verstuur' })])
    expect(twee.map((r) => r.brief?.status)).toEqual(['klaar', 'klaar'])
    expect(post.filter((p) => p.mails.length === 1).map((p) => p.mails[0]!.to[0])).toEqual(['goed1@x.be', 'fout@x.be', 'goed2@x.be'])
    expect(twee[1]!.brief!.aantal).toBe(2)
    expect(post[1]!.mails[0]!.reply_to).toBe('b-club@x.be')
    expect((await lijsten(payload)).map((l) => l.club)).toEqual([0, clubB])
  })

  it('zonder mail: online zetten kan wel', async () => {
    const { id, blokken } = (await brief('baas', { actie: 'maak' })).brief!
    await brief('baas', { id, actie: 'bewaar', onderwerp: 'A', blokken: [{ ...blokken[0], t: 'Dag' }] })
    expect((await brief('baas', { id, actie: 'online' })).brief).toMatchObject({ status: 'klaar', aantal: 0 })
    expect((await zie(null, id)).status).toBe(200)
  })

  it('niets via de gewone API; het adres gaat mee weg met het account, en alles met de club', async () => {
    for (const collection of ['nieuwsbrieven', 'nieuwsbrief-abonnees'] as const) await expect(payload.find({ collection, overrideAccess: false, user: wie.users.fed as never })).rejects.toThrow()
    await persoonlijkeBijzakenWissen(payload, wie.users.fan!.id)
    expect((await payload.count({ collection: 'nieuwsbrief-abonnees', where: { email: { equals: `fan-${S}@nb.be` } }, overrideAccess: true })).totalDocs).toBe(0)
    await payload.delete({ collection: 'clubs', id: clubB, overrideAccess: true })
    expect((await payload.count({ collection: 'nieuwsbrief-abonnees', where: { email: { equals: 'goed1@x.be' } }, overrideAccess: true })).totalDocs).toBe(0)
    expect((await payload.count({ collection: 'nieuwsbrieven', where: { club: { exists: false } }, overrideAccess: true })).totalDocs).toBe(1)
  })
})
