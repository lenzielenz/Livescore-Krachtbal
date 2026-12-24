// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { antwoord, herinner, komtHerinneringen, mijnVragen, ploegenVan, wieKomt } from '@/lib/wie-komt'
import config from '@/payload.config'

const S = Date.now()
const DAG = 86_400_000
let payload: Payload
const id: Record<string, number> = {}
const u: Record<string, Record<string, unknown>> = {}
const meldingen = (user: number, begin: string) =>
  payload.count({ collection: 'meldingen', where: { and: [{ user: { equals: user } }, { titel: { like: begin } }] }, overrideAccess: true }).then((r) => r.totalDocs)

describe('kom je?', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const maak = async (n: string) => {
      const club = await payload.create({ collection: 'clubs', data: { name: `${n} ${S}` }, overrideAccess: true })
      const team = await payload.create({ collection: 'teams', data: { name: `${n} ${S}`, club: club.id, category: 'U12', reeks: 'U12A' }, overrideAccess: true })
      return [Number(club.id), Number(team.id)]
    }
    ;[id.club, id.team] = await maak('Thuis')
    ;[id.club2, id.team2] = await maak('Uit')
    const speler = async (n: string, team: number) =>
      Number((await payload.create({ collection: 'players', data: { name: `${n} ${S}`, team, shirtNumber: 1 + Object.keys(id).length, vergunningsstatus: 'geldig' } as never, overrideAccess: true })).id)
    id.noor = await speler('Noor', id.team)
    id.lars = await speler('Lars', id.team)
    id.ander = await speler('Ander', id.team2)
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@komt.be`, password: 'geheim123', name: n, ...data } as never, overrideAccess: true })
      id[`u_${n}`] = Number(d.id)
      u[n] = { id: d.id, ...data }
    }
    await user('eerste', { roles: ['viewer'] }) // het allereerste account van een lege databank wordt admin
    await user('ouder', { roles: ['viewer'], kinderen: [id.noor] })
    await user('lars', { roles: ['club-lid'], club: id.club, player: id.lars })
    await user('coach', { roles: ['club-lid'], club: id.club, clubFuncties: ['coach'], functieTeams: [id.team] })
    await user('sr', { roles: ['scheidsrechter'], club: id.club })
    const match = async (dagen: number) =>
      Number((await payload.create({ collection: 'matches', data: { homeTeam: id.team, awayTeam: id.team2, reeks: 'U12A', date: new Date(Date.now() + dagen * DAG).toISOString(), status: 'scheduled' } as never, overrideAccess: true })).id)
    id.straks = await match(1.5)
    id.later = await match(10)
    id.ver = await match(40)
  }, 90_000)

  it('de ouder ziet enkel de komende wedstrijden van zijn kind', async () => {
    const v = await mijnVragen(payload, u.ouder)
    expect(v.map((x) => [x.matchId, x.playerId, x.antwoord])).toEqual([
      [id.straks, id.noor, null],
      [id.later, id.noor, null],
    ])
  })

  it('niemand antwoordt voor een ander, ook een scheidsrechter niet', async () => {
    for (const wie of [u.lars, u.sr, u.eerste, null]) expect(await antwoord(payload, wie, id.straks, id.noor, 'ja')).toMatchObject({ ok: false, status: 403 })
    expect(await antwoord(payload, u.coach, id.straks, id.ander, 'ja')).toMatchObject({ ok: false, status: 403 })
    expect(await ploegenVan(payload, u.sr)).toEqual([])
  })

  it('geen herinnering zolang de ploeg het niet gebruikt', async () => {
    await komtHerinneringen(payload)
    expect(await meldingen(id.u_ouder, 'Komt Noor')).toBe(0)
  })

  it('één antwoord, ook bij gelijktijdige tikken; de coach ziet het', async () => {
    const r = await Promise.all([antwoord(payload, u.ouder, id.later, id.noor, 'ja'), antwoord(payload, u.ouder, id.later, id.noor, 'ja'), antwoord(payload, u.coach, id.straks, id.lars, 'ja')])
    expect(r.every((x) => x.ok)).toBe(true)
    expect((await payload.count({ collection: 'match-komt', where: { match: { equals: id.later } }, overrideAccess: true })).totalDocs).toBe(1)
    const w = (await wieKomt(payload, await ploegenVan(payload, u.coach))).find((x) => x.matchId === id.later)!
    expect(Object.fromEntries(w.spelers.map((s) => [s.id, s.antwoord]))).toEqual({ [id.noor]: 'ja', [id.lars]: null })
  })

  it('laat afzeggen verwittigt de coach, vroeg afzeggen niet', async () => {
    await antwoord(payload, u.ouder, id.later, id.noor, 'nee')
    expect(await meldingen(id.u_coach, '✕ Noor')).toBe(0)
    await antwoord(payload, u.ouder, id.straks, id.noor, 'nee')
    expect(await meldingen(id.u_coach, '✕ Noor')).toBe(1)
    await antwoord(payload, u.ouder, id.straks, id.noor, null)
  })

  it('vanzelf herinneren: één keer, enkel wie nog niet antwoordde; de coach kan het zelf ook', async () => {
    await komtHerinneringen(payload)
    await komtHerinneringen(payload)
    expect(await meldingen(id.u_ouder, 'Komt Noor')).toBe(1)
    expect(await meldingen(id.u_lars, 'Komt Lars')).toBe(0)
    expect(await herinner(payload, u.coach, id.straks, id.team)).toBe(1)
    expect(await herinner(payload, u.coach, id.straks, id.team2)).toBeNull()
  })

  it('een begonnen wedstrijd ligt vast; verwijderen ruimt de antwoorden op', async () => {
    await payload.update({ collection: 'matches', id: id.straks, data: { status: 'live' }, overrideAccess: true })
    expect(await antwoord(payload, u.ouder, id.straks, id.noor, 'ja')).toMatchObject({ ok: false, status: 409 })
    await payload.delete({ collection: 'matches', id: id.later, overrideAccess: true })
    await payload.delete({ collection: 'players', id: id.lars, overrideAccess: true })
    expect((await payload.count({ collection: 'match-komt', where: { sleutel: { in: [`${id.later}|${id.noor}`, `${id.straks}|${id.lars}`] } }, overrideAccess: true })).totalDocs).toBe(0)
  })
})
