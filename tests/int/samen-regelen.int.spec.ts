// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { brusselsParts, dateStrBE, shiftDateStr } from '@/lib/datetime'
import { feedbackGeven, feedbackVoorLeider, feedbackWissen, mijnFeedback } from '@/lib/feedback'
import { materiaalClub, materiaalDoen, materiaalVan } from '@/lib/materiaal'
import { samenDoen, samenVoor } from '@/lib/samen'
import { antwoordTraining, herinnerTraining, komendeTrainingen, mijnTrainingen, trainingAfgelasten, urenToevoegen, urenVan, urenVerwijderen, wieKomtTrainen } from '@/lib/training-komt'
import { antwoord, ploegenVan } from '@/lib/wie-komt'
import config from '@/payload.config'

const S = Date.now()
const DAG = 86_400_000
let payload: Payload
const id: Record<string, number> = {}
const u: Record<string, Record<string, unknown>> = {}
const morgen = shiftDateStr(dateStrBE(), 1)
const weekdag = new Date(`${morgen}T12:00:00Z`).getUTCDay()

describe('samen regelen', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    for (const k of ['', '2']) {
      id[`club${k}`] = Number((await payload.create({ collection: 'clubs', data: { name: `Samen${k} ${S}` }, overrideAccess: true })).id)
      id[`team${k}`] = Number((await payload.create({ collection: 'teams', data: { name: `Samen${k} ${S}`, club: id[`club${k}`], category: 'U12', reeks: 'U12A' }, overrideAccess: true })).id)
    }
    let nr = 1
    const speler = async (n: string, team: number) => Number((await payload.create({ collection: 'players', data: { name: `${n} ${S}`, voornaam: n, team, shirtNumber: nr++, vergunningsstatus: 'geldig' } as never, overrideAccess: true })).id)
    for (const n of ['noor', 'lars', 'finn']) id[n] = await speler(n, id.team)
    id.ander = await speler('ander', id.team2)
    const user = async (n: string, data: Record<string, unknown>) => {
      const d = await payload.create({ collection: 'users', data: { email: `${n}-${S}@samen.be`, password: 'geheim123', name: n, ...data } as never, overrideAccess: true })
      u[n] = { id: Number(d.id), name: n, ...data }
    }
    await user('eerste', { roles: ['viewer'] })
    await user('mama', { roles: ['viewer'], kinderen: [id.noor] })
    await user('papa', { roles: ['viewer'], kinderen: [id.lars] })
    await user('opa', { roles: ['viewer'], kinderen: [id.finn] })
    await user('vreemd', { roles: ['viewer'], kinderen: [id.ander] })
    await user('coach', { roles: ['club-lid'], club: id.club, clubFuncties: ['coach'], functieTeams: [id.team] })
    await user('fed', { roles: ['federatie'] })
    id.uit = Number((await payload.create({ collection: 'matches', data: { homeTeam: id.team2, awayTeam: id.team, reeks: 'U12A', date: new Date(Date.now() + 5 * DAG).toISOString(), status: 'scheduled' } as never, overrideAccess: true })).id)
  }, 90_000)

  it('trainingen volgen uit het weekuur, ook over de zomertijd heen', () => {
    const uren = { id: 1, teamId: 1, weekdag: 0, datum: null, uur: '18:30', plaats: '', afgelast: [] }
    const t = komendeTrainingen([uren], 14, new Date('2027-03-20T12:00:00Z'))
    expect(t.map((x) => x.datum)).toEqual(['2027-03-21', '2027-03-28'])
    expect(t.map((x) => x.aftrap.toISOString())).toEqual(['2027-03-21T17:30:00.000Z', '2027-03-28T16:30:00.000Z'])
    expect(brusselsParts(t[1].aftrap)).toMatchObject({ hour: 18, minute: 30 })
  })

  it('kom je naar de training: ouder antwoordt, coach ziet het, een ander kan niets', async () => {
    const nieuw = { teamId: id.team, weekdag, datum: null, uur: '18:00', plaats: 'Sporthal' }
    // 31 februari bestaat niet.
    expect((await urenToevoegen(payload, u.coach, { ...nieuw, datum: `${new Date().getFullYear() + 1}-02-31` })).ok).toBe(false)
    for (const wie of [u.mama, u.vreemd, u.eerste]) expect(await urenToevoegen(payload, wie, nieuw)).toMatchObject({ ok: false, status: 403 })
    expect(await urenToevoegen(payload, u.coach, { ...nieuw, uur: '25:00' })).toMatchObject({ ok: false, status: 400 })
    expect(await urenToevoegen(payload, u.coach, nieuw)).toEqual({ ok: true })
    expect(await urenToevoegen(payload, u.coach, nieuw)).toEqual({ ok: true })
    const uren = await urenVan(payload, [id.team])
    expect(uren).toHaveLength(1)
    id.uren = uren[0].id
    expect((await mijnTrainingen(payload, u.mama)).map((t) => [t.datum, t.playerId, t.antwoord])).toContainEqual([morgen, id.noor, null])
    expect(await antwoordTraining(payload, u.papa, id.uren, morgen, id.noor, 'ja')).toMatchObject({ ok: false, status: 403 })
    expect(await antwoordTraining(payload, u.mama, id.uren, shiftDateStr(morgen, 1), id.noor, 'ja')).toMatchObject({ ok: false, status: 404 })
    expect((await Promise.all([1, 2].map(() => antwoordTraining(payload, u.mama, id.uren, morgen, id.noor, 'ja')))).every((r) => r.ok)).toBe(true)
    const [t] = await wieKomtTrainen(payload, await ploegenVan(payload, u.coach))
    expect(t.spelers.find((s) => s.id === id.noor)?.antwoord).toBe('ja')
    expect(await herinnerTraining(payload, u.coach, id.uren, morgen)).toBe(2)
    expect(await herinnerTraining(payload, u.mama, id.uren, morgen)).toBeNull()
  })

  it('een afgelaste training verdwijnt bij de ouder', async () => {
    expect(await trainingAfgelasten(payload, u.mama, id.uren, morgen, true)).toMatchObject({ ok: false })
    expect(await trainingAfgelasten(payload, u.coach, id.uren, morgen, true)).toEqual({ ok: true })
    expect((await mijnTrainingen(payload, u.mama)).some((t) => t.datum === morgen)).toBe(false)
    expect(await antwoordTraining(payload, u.mama, id.uren, morgen, id.noor, 'nee')).toMatchObject({ ok: false, status: 409 })
    expect(await urenVerwijderen(payload, u.vreemd, id.uren)).toMatchObject({ ok: false, status: 404 })
    expect(await urenVerwijderen(payload, u.coach, id.uren)).toEqual({ ok: true })
  })

  it('carpool: nooit meer spelers dan plaatsen, nooit in twee auto’s', async () => {
    const doe = (wie: string, a: Parameters<typeof samenDoen>[4]) => samenDoen(payload, u[wie], id.uit, id.team, a)
    const ritten = async (wie = 'mama') => (await samenVoor(payload, u[wie]))[0].ritten
    expect(await doe('vreemd', { actie: 'rit', plaatsen: 3, vertrek: '' })).toMatchObject({ ok: false, status: 403 })
    expect(await samenDoen(payload, u.vreemd, id.uit, id.team2, { actie: 'rit', plaatsen: 3, vertrek: '' })).toMatchObject({ ok: false, status: 409 })
    expect(await doe('mama', { actie: 'rit', plaatsen: 1, vertrek: '13u kerk' })).toEqual({ ok: true })
    const [rit] = await ritten()
    expect(rit).toMatchObject({ wie: 'mama', mijn: true, vertrek: '13u kerk' })
    expect(await doe('papa', { actie: 'mee', ritId: rit.id, playerId: id.finn })).toMatchObject({ ok: false, status: 403 })
    const r = await Promise.all([doe('papa', { actie: 'mee', ritId: rit.id, playerId: id.lars }), doe('opa', { actie: 'mee', ritId: rit.id, playerId: id.finn })])
    expect(r.filter((x) => x.ok)).toHaveLength(1)
    await doe('papa', { actie: 'uitstappen', playerId: id.lars })
    await doe('opa', { actie: 'uitstappen', playerId: id.finn })
    await doe('coach', { actie: 'rit', plaatsen: 2, vertrek: '' })
    await doe('papa', { actie: 'mee', ritId: rit.id, playerId: id.lars })
    const coachRit = (await ritten()).find((x) => x.wie === 'coach')!
    await doe('papa', { actie: 'mee', ritId: coachRit.id, playerId: id.lars })
    expect((await ritten()).map((x) => x.spelers.map((s) => s.naam))).toEqual([[], ['lars']])
    await antwoord(payload, u.papa, id.uit, id.lars, 'nee')
    expect((await ritten()).flatMap((x) => x.spelers)).toEqual([])
    expect((await samenVoor(payload, u.vreemd))[0].ritten).toEqual([])
  })

  it('taken: coach zet klaar, wie wil neemt', async () => {
    const doe = (wie: string, a: Parameters<typeof samenDoen>[4]) => samenDoen(payload, u[wie], id.uit, id.team, a)
    expect(await doe('mama', { actie: 'taak', wat: 'Kantine', aantal: 1 })).toMatchObject({ ok: false, status: 403 })
    expect(await doe('coach', { actie: 'taak', wat: 'Kantine', aantal: 1 })).toEqual({ ok: true })
    const [t] = (await samenVoor(payload, u.coach, { leider: true }))[0].taken
    const r = await Promise.all(['mama', 'papa'].map((w) => doe(w, { actie: 'neem', taakId: t.id })))
    expect(r.filter((x) => x.ok)).toHaveLength(1)
    expect((await samenVoor(payload, u.opa))[0].taken[0].wie).toHaveLength(1)
    expect(await doe('papa', { actie: 'taakweg', taakId: t.id })).toMatchObject({ ok: false, status: 403 })
    // Wie zijn account wist, houdt de taak niet bezet.
    await payload.update({ collection: 'match-taken', id: t.id, data: { wie: [99999999] }, overrideAccess: true })
    expect(await doe('opa', { actie: 'neem', taakId: t.id })).toEqual({ ok: true })
  })

  it('feedback: enkel de speler, zijn ouder en de coach', async () => {
    const v = { playerId: id.noor, soort: 'top', tekst: 'Sterk gespeeld' }
    for (const wie of [u.papa, u.vreemd, u.fed]) expect(await feedbackGeven(payload, wie, v)).toMatchObject({ ok: false, status: 403 })
    expect(await feedbackGeven(payload, u.coach, { ...v, playerId: id.ander })).toMatchObject({ ok: false, status: 403 })
    expect(await feedbackGeven(payload, u.coach, v)).toEqual({ ok: true })
    expect(await mijnFeedback(payload, u.papa)).toEqual([])
    const [f] = await mijnFeedback(payload, u.mama)
    expect(f).toMatchObject({ tekst: 'Sterk gespeeld', door: 'coach' })
    expect((await feedbackVoorLeider(payload, u.fed)).feedback).toEqual([])
    expect(await feedbackWissen(payload, u.mama, f.id)).toMatchObject({ ok: false })
    expect(await feedbackWissen(payload, u.coach, f.id)).toEqual({ ok: true })
  })

  it('materiaal: nooit meer uitgeleend dan er is, en enkel van de eigen club', async () => {
    expect(await materiaalClub(payload, u.mama)).toBeNull()
    expect(await materiaalClub(payload, u.coach)).toBe(id.club)
    await materiaalDoen(payload, id.club, { actie: 'bewaar', id: null, naam: 'Bal', aantal: 2 })
    const lees = async () => (await materiaalVan(payload, id.club))[0]
    const m = await lees()
    expect(await materiaalDoen(payload, id.club2, { actie: 'weg', id: m.id })).toMatchObject({ ok: false, status: 404 })
    expect(await materiaalDoen(payload, id.club, { actie: 'leen', id: m.id, playerId: id.ander, aantal: 1 })).toMatchObject({ ok: false, status: 404 })
    const r = await Promise.all([id.noor, id.lars, id.finn].map((playerId) => materiaalDoen(payload, id.club, { actie: 'leen', id: m.id, playerId, aantal: 1 })))
    expect(r.filter((x) => x.ok)).toHaveLength(2)
    expect(await materiaalDoen(payload, id.club, { actie: 'bewaar', id: m.id, naam: 'Bal', aantal: 1 })).toMatchObject({ ok: false, status: 409 })
    expect(await materiaalDoen(payload, id.club, { actie: 'weg', id: m.id })).toMatchObject({ ok: false, status: 409 })
    for (const x of (await lees()).uit) expect(await materiaalDoen(payload, id.club, { actie: 'terug', id: m.id, playerId: x.playerId, aantal: 1 })).toEqual({ ok: true })
    expect((await lees()).uit).toEqual([])
  })

  it('wedstrijd, speler en ploeg blijven verwijderbaar', async () => {
    await urenToevoegen(payload, u.coach, { teamId: id.team, weekdag, datum: null, uur: '19:00', plaats: '' })
    const [t] = await urenVan(payload, [id.team])
    await antwoordTraining(payload, u.mama, t.id, morgen, id.noor, 'ja')
    await feedbackGeven(payload, u.coach, { playerId: id.noor, soort: 'top', tekst: 'x' })
    await payload.delete({ collection: 'matches', id: id.uit, overrideAccess: true })
    await payload.delete({ collection: 'players', id: id.noor, overrideAccess: true })
    await payload.delete({ collection: 'teams', id: id.team, overrideAccess: true })
    expect(await urenVan(payload, [id.team])).toEqual([])
  })
})
