// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

process.env.PLATFORM_OMGEVING = 'federatie-test'

import config from '@/payload.config'
import { GET as brevetRoute } from '@/app/api/scheidsrechter/loopbaan/brevet/route'
import { GET as leesRoute, POST as route } from '@/app/api/scheidsrechter/loopbaan/route'
import { laadPersoneel, redenenTegen } from '@/lib/sr-aanduiding'
import { mijnLoopbaan, type OpleidingBeeld } from '@/lib/sr-loopbaan-server'

// Van kandidaat tot brevet, met echte logins: het comité start en neemt examens af, de begeleider beoordeelt de
// stagewedstrijden, en onderweg weet het verdelen telkens of deze persoon mag fluiten.

let payload: Payload
const S = Date.now()
const PW = 'loopbaan-12345'
const tok: Record<string, string> = {}
const usr: Record<string, number> = {}
const ids = { A: 0, B: 0, tA: 0, tB: 0, lid: 0, coach: 0, kand: 0, m: [] as number[], straks: 0 }
const goed = { regels: 4, plaats: 4, gezag: 3, contact: 5, blad: 4 }

async function login(n: string, data: Record<string, unknown>) {
  const u = await payload.create({ collection: 'users', data: { email: `sl-${n}-${S}@test.be`, password: PW, name: n, ...data } as never, overrideAccess: true })
  usr[n] = Number(u.id)
  tok[n] = String((await payload.login({ collection: 'users', data: { email: `sl-${n}-${S}@test.be`, password: PW } })).token)
}
const kop = (n?: string): Record<string, string> => ({ 'Content-Type': 'application/json', ...(n ? { Authorization: `JWT ${tok[n]}` } : {}) })
const post = async (body: Record<string, unknown>, n?: string) => {
  const res = await route(new Request('http://localhost/api', { method: 'POST', headers: kop(n), body: JSON.stringify(body) }))
  return { status: res.status, j: (await res.json()) as { id?: number; error?: string; beeld?: OpleidingBeeld } }
}
const mag = async (matchId: number) => {
  const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, overrideAccess: true })
  const dag = String(m.date).slice(0, 10)
  return redenenTegen(m as never, ids.kand, await laadPersoneel(payload, dag, dag))
}
const fase = (r: { j: { beeld?: OpleidingBeeld } }) => r.j.beeld?.dossiers.find((d) => d.id === ids.kand)?.fase

describe('opleiding en brevet', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'users', data: { email: `sl-eerste-${S}@test.be`, password: PW }, overrideAccess: true })
    const club = async (n: string) => Number((await payload.create({ collection: 'clubs', data: { name: `SL ${n} ${S}` } as never, overrideAccess: true })).id)
    const ploeg = async (c: number) => Number((await payload.create({ collection: 'teams', data: { name: `SL ploeg ${c} ${S}`, club: c, reeks: 'LH', category: 'senioren' } as never, overrideAccess: true })).id)
    ids.A = await club('A')
    ids.B = await club('B')
    ids.tA = await ploeg(ids.A)
    ids.tB = await ploeg(ids.B)
    const C = await club('C')
    const [t1, t2] = [await ploeg(C), await ploeg(await club('D'))]
    ids.lid = Number((await payload.create({ collection: 'players', data: { team: ids.tA, shirtNumber: 4, name: `Kandi Daat${S}`, vergunningsstatus: 'geldig', registratieStatus: 'goedgekeurd' } as never, overrideAccess: true })).id)
    const match = async (dagen: number) => Number((await payload.create({ collection: 'matches', data: { homeTeam: t1, awayTeam: t2, date: new Date(Date.now() + dagen * 86_400_000).toISOString(), status: 'scheduled', reeks: 'LH' } as never, overrideAccess: true })).id)
    ids.m = [await match(-9), await match(-2)]
    ids.straks = await match(9)
    await login('fed', { roles: ['federatie'] })
    await login('kand', { club: ids.A, player: ids.lid })
    await login('coach', { roles: ['scheidsrechter'], club: ids.B })
    await login('ander', { roles: ['scheidsrechter'] })
    ids.coach = Number((await payload.create({ collection: 'officials', data: { name: `Coach ${S}`, type: 'scheidsrechter', user: usr.coach } as never, overrideAccess: true })).id)
    await payload.create({ collection: 'officials', data: { name: `Ander ${S}`, type: 'scheidsrechter', user: usr.ander } as never, overrideAccess: true })
  }, 120_000)

  it('is afgeschermd: enkel het comité start en leest', async () => {
    expect((await post({ actie: 'kandidaat', speler: ids.lid })).status).toBe(401)
    expect((await post({ actie: 'kandidaat', speler: ids.lid }, 'coach')).status).toBe(403)
    expect((await leesRoute(new Request('http://localhost/api?q=kandi', { headers: kop('coach') }))).status).toBe(403)
    const j = (await (await leesRoute(new Request('http://localhost/api?q=kandi', { headers: kop('fed') }))).json()) as { leden: { id: number }[] }
    expect(j.leden.map((l) => l.id)).toContain(ids.lid)
  })

  it('start een lid met zijn account en club, en maar één keer', async () => {
    const r = await post({ actie: 'kandidaat', speler: ids.lid }, 'fed')
    ids.kand = r.j.id!
    expect(fase(r)).toBe('theorie')
    expect(r.j.beeld!.clubs.find((c) => c.id === ids.A)).toMatchObject({ actief: 0, opleiding: 1 })
    expect(r.j.beeld!.clubs.find((c) => c.id === ids.B)).toMatchObject({ actief: 1 })
    expect((await payload.findByID({ collection: 'users', id: usr.kand!, depth: 0, overrideAccess: true })).roles).toContain('scheidsrechter')
    expect((await post({ actie: 'kandidaat', speler: ids.lid }, 'fed')).status).toBe(409)
  })

  it('laat pas fluiten na beide examens', async () => {
    expect(await mag(ids.straks)).toEqual(['nog geen examen'])
    expect((await post({ actie: 'examen', official: ids.kand, soort: 'praktijk', geslaagd: true }, 'fed')).status).toBe(409)
    expect((await post({ actie: 'examen', official: ids.kand, soort: 'theorie', geslaagd: true }, 'coach')).status).toBe(403)
    expect(fase(await post({ actie: 'examen', official: ids.kand, soort: 'theorie', geslaagd: false, score: '45' }, 'fed'))).toBe('theorie')
    expect(fase(await post({ actie: 'examen', official: ids.kand, soort: 'theorie', geslaagd: true, score: '72,5' }, 'fed'))).toBe('praktijk')
    expect(await mag(ids.straks)).toEqual(['nog geen examen'])
    expect(fase(await post({ actie: 'examen', official: ids.kand, soort: 'praktijk', geslaagd: true }, 'fed'))).toBe('stage')
    expect(await mag(ids.straks)).toEqual([])
  })

  it('laat enkel de begeleider of het comité beoordelen, over wat hij echt floot', async () => {
    for (const m of ids.m) await payload.create({ collection: 'matchsheets', data: { match: m, assignedReferee: ids.kand } as never, overrideAccess: true })
    const e = { actie: 'evalueren', official: ids.kand, match: ids.m[0], scores: goed, gunstig: true, tekst: 'Mooi.' }
    expect((await post(e, 'coach')).status).toBe(403)
    expect((await post({ actie: 'instellen', official: ids.kand, begeleider: ids.coach, stageDoel: 2 }, 'fed')).status).toBe(200)
    const taak = await mijnLoopbaan(payload, ids.coach)
    expect(taak.beoordelen.map((b) => b.match).sort()).toEqual([...ids.m].sort())
    expect((await post(e, 'ander')).status).toBe(403)
    expect((await post(e, 'kand')).status).toBe(403)
    expect((await post({ ...e, scores: { regels: 4 } }, 'coach')).status).toBe(400)
    expect((await post({ ...e, match: ids.straks }, 'coach')).status).toBe(409)
    expect((await post(e, 'coach')).status).toBe(200)
    expect((await post(e, 'coach')).status).toBe(200) // nog eens = bijwerken
    const na = await mijnLoopbaan(payload, ids.kand)
    expect(na.dossier).toMatchObject({ fase: 'stage', gunstig: 1 })
    expect(na.dossier!.evaluaties).toHaveLength(1)
    expect((await mijnLoopbaan(payload, ids.coach)).beoordelen.map((b) => b.match)).toEqual([ids.m[1]])
  })

  it('geeft het brevet pas na een gunstige stage', async () => {
    expect((await post({ actie: 'brevet', official: ids.kand }, 'fed')).status).toBe(409)
    expect((await brevetRoute(new Request(`http://localhost/x?id=${ids.kand}`, { headers: kop('kand') }))).status).toBe(404)
    await post({ actie: 'evalueren', official: ids.kand, match: ids.m[1], scores: goed, gunstig: false }, 'coach')
    expect((await mijnLoopbaan(payload, ids.kand)).dossier?.fase).toBe('stage')
    await post({ actie: 'evalueren', official: ids.kand, match: ids.m[1], scores: goed, gunstig: true }, 'coach')
    expect((await mijnLoopbaan(payload, ids.kand)).dossier?.fase).toBe('toekennen')
    expect((await post({ actie: 'brevet', official: ids.kand, nr: 'B-12' }, 'coach')).status).toBe(403)
    const r = await post({ actie: 'brevet', official: ids.kand, nr: 'B-12' }, 'fed')
    expect(fase(r)).toBe('brevet')
    expect(r.j.beeld!.clubs.find((c) => c.id === ids.A)).toMatchObject({ actief: 1, opleiding: 0 })
    const pdf = await brevetRoute(new Request(`http://localhost/x?id=${ids.kand}`, { headers: kop('kand') }))
    expect([pdf.status, pdf.headers.get('Content-Type')]).toEqual([200, 'application/pdf'])
    expect((await brevetRoute(new Request(`http://localhost/x?id=${ids.kand}`, { headers: kop('ander') }))).status).toBe(404)
  })

  it('maakt het brevet ongeldig zonder vergunning, en laat hem zelf zijn seizoen aangeven', async () => {
    await payload.update({ collection: 'players', id: ids.lid, data: { vergunningsstatus: 'geen' } as never, overrideAccess: true })
    expect(await mag(ids.straks)).toEqual(['geen vergunning'])
    await payload.update({ collection: 'players', id: ids.lid, data: { vergunningsstatus: 'geldig' } as never, overrideAccess: true })
    expect((await post({ actie: 'seizoen', antwoord: 'soms', scherm: 'portaal' }, 'kand')).status).toBe(200)
    expect((await mijnLoopbaan(payload, ids.kand)).dossier?.volgend).toBe('soms')
    await post({ actie: 'instellen', official: ids.kand, inactief: true }, 'fed')
    expect(await mag(ids.straks)).toEqual(['inactief'])
  })

  it('legt de boete voor een club zonder scheidsrechter één keer per seizoen op', async () => {
    expect((await post({ actie: 'boete', club: ids.A, bedrag: '125' }, 'coach')).status).toBe(403)
    const r = await post({ actie: 'boete', club: ids.A, bedrag: '125' }, 'fed')
    expect(r.j.beeld!.clubs.find((c) => c.id === ids.A)?.boete).toBe(true)
    expect((await post({ actie: 'boete', club: ids.A, bedrag: '125' }, 'fed')).status).toBe(409)
  })

  it('ruimt loopbaan en evaluaties mee op met het dossier', async () => {
    await payload.delete({ collection: 'matchsheets', where: { assignedReferee: { equals: ids.kand } }, overrideAccess: true })
    await payload.delete({ collection: 'officials', id: ids.kand, overrideAccess: true })
    expect((await payload.count({ collection: 'sr-loopbanen', where: { official: { equals: ids.kand } }, overrideAccess: true })).totalDocs).toBe(0)
  })
})
