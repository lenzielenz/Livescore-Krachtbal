import type { Payload } from 'payload'

import { brusselsWallUtc, dateStrBE, formatDateTimeBE, shiftDateStr } from './datetime'
import { IN_PLOEG } from './indeling'
import { accountsVanSpeler, meld, relId } from './meldingen'
import { eigenSpelers, ploegenVan, spelersVan, type Komt, type SpelerKomt, type Uitkomst } from './wie-komt'
import { reeksNaam } from './reeksen'
import { isDag } from './sr-beschikbaarheid'

// "Kom je?" voor trainingen. Een club zet haar vaste uren één keer; de trainingen zelf worden daaruit
// berekend en nergens bewaard. Enkel de antwoorden zijn rijen, met de datum erbij.

export type Uren = { id: number; teamId: number; weekdag: number | null; datum: string | null; uur: string; plaats: string; afgelast: string[] }
export type TrainingKomt = { urenId: number; datum: string; teamId: number; ploeg: string; aftrap: string; plaats: string; afgelast: boolean; spelers: SpelerKomt[] }
export type MijnTraining = { urenId: number; datum: string; playerId: number; speler: string; aftrap: string; plaats: string; antwoord: Komt | null }

/** Zoveel dagen vooruit: de speler ziet de komende week, de coach ook de volgende. */
export const TRAINING_DAGEN = { speler: 7, coach: 14 }

const UUR = /^([01]\d|2[0-3]):[0-5]\d$/
const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })
const sleutelVan = (urenId: number, datum: string, playerId: number) => `${urenId}|${datum}|${playerId}`

export function aanvang(datum: string, uur: string): Date {
  const [y, m, d] = datum.split('-').map(Number)
  const [h, min] = uur.split(':').map(Number)
  return brusselsWallUtc(y, m, d, h, min)
}

/** Valt er op deze dag een training volgens dit uur? */
export const opDag = (u: Pick<Uren, 'weekdag' | 'datum'>, datum: string): boolean =>
  u.datum != null ? u.datum === datum : u.weekdag === new Date(`${datum}T12:00:00Z`).getUTCDay()

/** De komende trainingen, op datum. Wat al begonnen is telt niet meer. */
export function komendeTrainingen(uren: Uren[], dagen: number, nu: Date = new Date()): { uren: Uren; datum: string; aftrap: Date }[] {
  const uit: { uren: Uren; datum: string; aftrap: Date }[] = []
  for (let i = 0; i <= dagen; i++) {
    const datum = shiftDateStr(dateStrBE(nu), i)
    for (const u of uren) {
      const aftrap = aanvang(datum, u.uur)
      if (opDag(u, datum) && aftrap > nu) uit.push({ uren: u, datum, aftrap })
    }
  }
  return uit.sort((a, b) => a.aftrap.getTime() - b.aftrap.getTime())
}

const naarUren = (d: Record<string, unknown>): Uren => ({
  id: Number(d.id),
  teamId: relId(d.team) ?? -1,
  weekdag: d.weekdag == null ? null : Number(d.weekdag),
  datum: d.datum ? String(d.datum) : null,
  uur: String(d.uur),
  plaats: String(d.plaats ?? ''),
  afgelast: Array.isArray(d.afgelast) ? d.afgelast.map(String) : [],
})

export async function urenVan(payload: Payload, teamIds: number[]): Promise<Uren[]> {
  if (!teamIds.length) return []
  const res = await payload.find({ collection: 'training-uren', where: { team: { in: teamIds } }, sort: 'uur', depth: 0, limit: 1000, pagination: false, overrideAccess: true })
  return (res.docs as unknown as Record<string, unknown>[]).map(naarUren)
}

async function antwoorden(payload: Payload, urenIds: number[], vanaf: string): Promise<Map<string, Komt>> {
  const res = await payload.find({ collection: 'training-komt', where: { and: [{ uren: { in: urenIds } }, { datum: { greater_than_equal: vanaf } }] }, depth: 0, limit: 20000, pagination: false, overrideAccess: true })
  return new Map(res.docs.map((d) => [d.sleutel, d.antwoord]))
}

export async function mijnTrainingen(payload: Payload, user: unknown, nu: Date = new Date()): Promise<MijnTraining[]> {
  const ids = eigenSpelers(user)
  if (!ids.length) return []
  const spelers = await payload.find({ collection: 'players', where: { and: [{ id: { in: ids } }, ...IN_PLOEG, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }] }, select: { name: true, voornaam: true, team: true }, depth: 0, limit: 20, overrideAccess: true })
  const uren = await urenVan(payload, [...new Set(spelers.docs.map((p) => relId(p.team)).filter((x): x is number => x != null))])
  if (!uren.length) return []
  const al = await antwoorden(payload, uren.map((u) => u.id), dateStrBE(nu))
  return komendeTrainingen(uren, TRAINING_DAGEN.speler, nu)
    .filter((t) => !t.uren.afgelast.includes(t.datum))
    .flatMap((t) =>
      spelers.docs
        .filter((p) => relId(p.team) === t.uren.teamId)
        .map((p) => ({ urenId: t.uren.id, datum: t.datum, playerId: Number(p.id), speler: String(p.voornaam || p.name || ''), aftrap: t.aftrap.toISOString(), plaats: t.uren.plaats, antwoord: al.get(sleutelVan(t.uren.id, t.datum, Number(p.id))) ?? null })),
    )
}

type Ploeg = Awaited<ReturnType<typeof ploegenVan>>[number]

export async function wieKomtTrainen(payload: Payload, ploegen: Ploeg[], nu: Date = new Date()): Promise<TrainingKomt[]> {
  const uren = await urenVan(payload, ploegen.map((p) => p.id))
  if (!uren.length) return []
  const [spelers, al] = await Promise.all([spelersVan(payload, [...new Set(uren.map((u) => u.teamId))]), antwoorden(payload, uren.map((u) => u.id), dateStrBE(nu))])
  return komendeTrainingen(uren, TRAINING_DAGEN.coach, nu).map((t) => {
    const p = ploegen.find((x) => x.id === t.uren.teamId)!
    return {
      urenId: t.uren.id,
      datum: t.datum,
      teamId: p.id,
      ploeg: p.reeks ? reeksNaam(p.reeks) : String(p.name ?? ''),
      aftrap: t.aftrap.toISOString(),
      plaats: t.uren.plaats,
      afgelast: t.uren.afgelast.includes(t.datum),
      spelers: spelers.filter((s) => s.team === p.id).map((s) => ({ id: s.id, naam: s.naam, antwoord: al.get(sleutelVan(t.uren.id, t.datum, s.id)) ?? null })),
    }
  })
}

const leidtPloeg = async (payload: Payload, user: unknown, teamId: number) => (await ploegenVan(payload, user)).some((p) => p.id === teamId)

export async function antwoordTraining(payload: Payload, user: unknown, urenId: number, datum: string, playerId: number, a: Komt | null, nu: Date = new Date()): Promise<Uitkomst> {
  const speler = await payload.findByID({ collection: 'players', id: playerId, depth: 0, disableErrors: true, overrideAccess: true })
  const team = relId(speler?.team)
  if (!speler || team == null || !(eigenSpelers(user).includes(playerId) || (await leidtPloeg(payload, user, team)))) return fout(403, 'Je kan enkel voor jezelf, je kind of je ploeg antwoorden.')
  const u = (await urenVan(payload, [team])).find((x) => x.id === urenId)
  if (!u || !isDag(datum) || !opDag(u, datum) || datum > shiftDateStr(dateStrBE(nu), TRAINING_DAGEN.coach)) return fout(404, 'Die training bestaat niet.')
  if (u.afgelast.includes(datum)) return fout(409, 'Deze training gaat niet door.')
  if (aanvang(datum, u.uur) <= nu) return fout(409, 'Deze training is al begonnen.')
  const sleutel = sleutelVan(urenId, datum, playerId)
  const where = { sleutel: { equals: sleutel } }
  if (a == null) {
    await payload.delete({ collection: 'training-komt', where, overrideAccess: true })
    return { ok: true }
  }
  const werkBij = async () => (await payload.update({ collection: 'training-komt', where, data: { antwoord: a }, depth: 0, overrideAccess: true })).docs.length > 0
  if (!(await werkBij())) {
    try {
      await payload.create({ collection: 'training-komt', data: { uren: urenId, player: playerId, datum, antwoord: a, sleutel }, depth: 0, overrideAccess: true })
    } catch (err) {
      if (!(await werkBij())) throw err
    }
  }
  return { ok: true }
}

/** Herinner wie nog niet antwoordde. Null = mag niet of bestaat niet. */
export async function herinnerTraining(payload: Payload, user: unknown, urenId: number, datum: string, nu: Date = new Date()): Promise<number | null> {
  const t = (await wieKomtTrainen(payload, await ploegenVan(payload, user), nu)).find((x) => x.urenId === urenId && x.datum === datum && !x.afgelast)
  if (!t) return null
  let n = 0
  for (const s of t.spelers) {
    if (s.antwoord == null && (await meld(payload, await accountsVanSpeler(payload, s.id), { titel: `Komt ${s.naam} trainen?`, tekst: formatDateTimeBE(t.aftrap), url: '/hub' }))) n += 1
  }
  return n
}

export async function urenToevoegen(payload: Payload, user: unknown, v: { teamId: number; weekdag: unknown; datum: unknown; uur: unknown; plaats: unknown }): Promise<Uitkomst> {
  if (!(await leidtPloeg(payload, user, v.teamId))) return fout(403, 'Je leidt deze ploeg niet.')
  const uur = String(v.uur ?? '')
  const datum = v.datum ? String(v.datum) : null
  const weekdag = datum || v.weekdag == null || v.weekdag === '' ? null : Number(v.weekdag)
  if (!UUR.test(uur)) return fout(400, 'Kies een uur.')
  if (datum ? !isDag(datum) || datum < dateStrBE() : !Number.isInteger(weekdag) || weekdag! < 0 || weekdag! > 6) return fout(400, 'Kies een dag.')
  const al = (await urenVan(payload, [v.teamId])).some((u) => u.uur === uur && u.weekdag === weekdag && u.datum === datum)
  if (!al) await payload.create({ collection: 'training-uren', data: { team: v.teamId, weekdag, datum, uur, plaats: String(v.plaats ?? '').trim().slice(0, 80) }, overrideAccess: true })
  return { ok: true }
}

const eigenUur = async (payload: Payload, user: unknown, id: number): Promise<Uren | null> => {
  const d = await payload.findByID({ collection: 'training-uren', id, depth: 0, disableErrors: true, overrideAccess: true })
  const u = d ? naarUren(d as unknown as Record<string, unknown>) : null
  return u && (await leidtPloeg(payload, user, u.teamId)) ? u : null
}

export async function urenVerwijderen(payload: Payload, user: unknown, id: number): Promise<Uitkomst> {
  if (!(await eigenUur(payload, user, id))) return fout(404, 'Trainingsuur niet gevonden.')
  await payload.delete({ collection: 'training-komt', where: { uren: { equals: id } }, overrideAccess: true })
  await payload.delete({ collection: 'training-uren', id, overrideAccess: true })
  return { ok: true }
}

/** Eén training aflassen of toch laten doorgaan. Bij aflassen krijgt de hele ploeg een melding. */
export async function trainingAfgelasten(payload: Payload, user: unknown, id: number, datum: string, weg: boolean): Promise<Uitkomst> {
  const u = await eigenUur(payload, user, id)
  if (!u || !isDag(datum) || !opDag(u, datum)) return fout(404, 'Die training bestaat niet.')
  if (u.afgelast.includes(datum) === weg) return { ok: true }
  await payload.update({ collection: 'training-uren', id, data: { afgelast: [...u.afgelast.filter((d) => d !== datum && d >= dateStrBE()), ...(weg ? [datum] : [])] }, overrideAccess: true })
  const m = { titel: weg ? '✕ Training gaat niet door' : '✓ Training gaat toch door', tekst: formatDateTimeBE(aanvang(datum, u.uur)), url: '/hub' }
  const accounts = new Set<number>()
  for (const s of await spelersVan(payload, [u.teamId])) for (const a of await accountsVanSpeler(payload, s.id)) accounts.add(a)
  await meld(payload, [...accounts], m).catch(() => 0)
  return { ok: true }
}
