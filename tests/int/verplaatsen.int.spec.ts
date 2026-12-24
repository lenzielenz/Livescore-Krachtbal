// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { verplaatsingAanvragen, verplaatsingBeantwoorden, verplaatsingControle, verplaatsingen } from '@/lib/verplaatsing'
import config from '@/payload.config'

const S = Date.now()
let payload: Payload
const id: Record<string, number> = {}
const u: Record<string, never> = {}
const over = (dagen: number, uur = 13) => {
  const d = new Date(Date.now() + dagen * 86_400_000)
  d.setUTCHours(uur, 30, 0, 0)
  return d.toISOString()
}
const bel = async (wie: string) => (await payload.find({ collection: 'meldingen', where: { user: { equals: id[`u_${wie}`] } }, sort: '-id', limit: 50, overrideAccess: true })).docs.map((m) => m.titel)
const match = async (thuis: string, uit: string, date: string) => Number((await payload.create({ collection: 'matches', data: { homeTeam: id[thuis], awayTeam: id[uit], reeks: 'U12A', date, status: 'scheduled' } as never, overrideAccess: true })).id)
const datum = async (m: number) => (await payload.findByID({ collection: 'matches', id: m, depth: 0, overrideAccess: true })).date

describe('een wedstrijd verplaatsen', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const k of ['thuis', 'uit', 'derde']) {
      id[`c_${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `${k} ${S}` }, overrideAccess: true })).id)
      id[k] = Number((await payload.create({ collection: 'teams', data: { name: `${k} ${S}`, club: id[`c_${k}`], category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    }
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@vp.be`, password: 'geheim123', name: n, ...data } as never, overrideAccess: true })
      id[`u_${n}`] = Number(d.id)
      u[n] = { id: Number(d.id), ...data } as never
    }
    await user('eerste', { roles: ['viewer'] })
    for (const k of ['thuis', 'uit', 'derde']) await user(k, { roles: ['club-beheerder'], club: id[`c_${k}`] })
    await user('fed', { roles: ['federatie'] })
    id.speler = Number((await payload.create({ collection: 'players', data: { name: `Speler ${S}`, team: id.thuis, shirtNumber: 1, vergunningsstatus: 'geldig' } as never, overrideAccess: true })).id)
    id.match = await match('thuis', 'uit', over(10))
  }, 90_000)

  it('de thuisclub stelt voor: rechtstreeks bij de federatie, de tegenpartij hoort het', async () => {
    expect(await verplaatsingAanvragen(payload, u.derde, id.match, over(11), 'x')).toMatchObject({ ok: false, status: 403 })
    const r = await verplaatsingAanvragen(payload, u.thuis, id.match, over(11), 'Te weinig spelers')
    expect(r.ok).toBe(true)
    const [a] = await verplaatsingen(payload, { match: { equals: id.match } })
    id.aanvraag = a.id
    expect(a.status).toBe('wacht_federatie')
    expect((await bel('fed'))[0]).toContain('Te beslissen')
    expect((await bel('uit'))[0]).toContain('Voorstel')
    expect(await verplaatsingAanvragen(payload, u.uit, id.match, over(12), 'x')).toMatchObject({ ok: false, status: 409 })
  })

  it('de tegenpartij meldt dat het niet past, maar houdt niets tegen', async () => {
    expect(await verplaatsingBeantwoorden(payload, u.derde, id.aanvraag, 'bezwaar', 'nee')).toMatchObject({ ok: false, status: 403 })
    expect(await verplaatsingBeantwoorden(payload, u.uit, id.aanvraag, 'bezwaar', 'Eigen tornooi')).toEqual({ ok: true })
    expect((await verplaatsingen(payload, { id: { equals: id.aanvraag } }))[0]).toMatchObject({ status: 'wacht_federatie', tegenpartijOpmerking: 'Eigen tornooi' })
    expect((await bel('fed'))[0]).toContain('Past niet')
  })

  it('goedgekeurd: nieuwe datum, beide clubs horen het, en "Kom je?" begint opnieuw', async () => {
    await payload.create({ collection: 'match-komt', data: { match: id.match, player: id.speler, sleutel: `${id.match}|${id.speler}`, antwoord: 'ja' }, overrideAccess: true })
    expect(await verplaatsingBeantwoorden(payload, u.thuis, id.aanvraag, 'goedkeuren')).toMatchObject({ ok: false, status: 403 })
    expect(await verplaatsingBeantwoorden(payload, u.fed, id.aanvraag, 'goedkeuren')).toEqual({ ok: true })
    expect(await datum(id.match)).toBe(over(11))
    expect((await bel('thuis')).filter((t) => /Goedgekeurd|Verplaatst/.test(t))).toEqual([expect.stringContaining('✅ Goedgekeurd')])
    expect((await bel('uit'))[0]).toContain('Verplaatst')
    expect((await payload.count({ collection: 'match-komt', where: { match: { equals: id.match } }, overrideAccess: true })).totalDocs).toBe(0)
  })

  it('een ander uur op dezelfde dag laat "Kom je?" staan', async () => {
    await payload.create({ collection: 'match-komt', data: { match: id.match, player: id.speler, sleutel: `${id.match}|${id.speler}`, antwoord: 'ja' }, overrideAccess: true })
    await payload.update({ collection: 'matches', id: id.match, data: { date: over(11, 10) }, overrideAccess: true })
    expect((await payload.count({ collection: 'match-komt', where: { match: { equals: id.match } }, overrideAccess: true })).totalDocs).toBe(1)
  })

  it('de uitclub vraagt het eerst aan de thuisclub', async () => {
    const m = await match('derde', 'uit', over(20))
    expect((await verplaatsingAanvragen(payload, u.uit, m, over(21), 'Busprobleem')).ok).toBe(true)
    const [a] = await verplaatsingen(payload, { match: { equals: m } })
    expect(a.status).toBe('wacht_tegenpartij')
    expect(await verplaatsingBeantwoorden(payload, u.derde, a.id, 'akkoord')).toEqual({ ok: true })
    expect((await verplaatsingen(payload, { id: { equals: a.id } }))[0].status).toBe('wacht_federatie')
  })

  it('de controle ziet of er een veld vrij is en of iemand die dag al speelt', async () => {
    const m = await match('thuis', 'derde', over(30))
    expect((await verplaatsingControle(payload, u.thuis, m, over(31)))?.punten).toEqual([{ ok: true, tekst: 'Veld vrij' }])
    await match('thuis', 'uit', over(31))
    const c = await verplaatsingControle(payload, u.thuis, m, over(31))
    expect(c?.punten.map((p) => p.ok)).toEqual([false, false])
    await payload.update({ collection: 'clubs', id: id.c_thuis, data: { velden: 2 }, overrideAccess: true })
    expect((await verplaatsingControle(payload, u.thuis, m, over(31)))?.punten[0]).toEqual({ ok: true, tekst: 'Veld vrij' })
    expect(await verplaatsingControle(payload, u.uit, m, over(31))).toBeNull()
  })
})
