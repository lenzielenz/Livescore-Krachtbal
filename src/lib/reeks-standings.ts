import type { Payload, Where } from 'payload'

import { competitionWhere } from './analyse-access'
import type { ClinchContext } from './championship'
import { buildScoreboards } from './match-engine'
import { seasonFromDate } from './seasons'
import { computeStandings, type Gelijkregel, resolveForfait, type StandingRow, type StandingsMatch } from './standings'

// Bouwt de actuele stand én het aantal resterende wedstrijden per ploeg voor één reeks. Gedeeld
// door de rangschikking-/kampioenschapslogica.

const rel = (v: unknown): number | null =>
  v && typeof v === 'object'
    ? ((v as { id?: number }).id ?? null)
    : typeof v === 'number'
      ? v
      : null

/**
 * Wedstrijden van één seizoen. Oude wedstrijden zonder seizoen tellen mee op hun datum (1 juli tot
 * 30 juni), zodat ze niet uit elke rangschikking verdwijnen.
 */
export function seizoenWhere(seizoen: string): Where {
  const start = Number(seizoen.slice(0, 4))
  return {
    or: [
      { seizoen: { equals: seizoen } },
      { and: [{ or: [{ seizoen: { exists: false } }, { seizoen: { equals: '' } }] }, { date: { greater_than_equal: `${start}-06-30T22:00:00.000Z` } }, { date: { less_than: `${start + 1}-06-30T22:00:00.000Z` } }] },
    ],
  }
}

/** Enkel echte competitiewedstrijden van deze reeks: geen testwedstrijden, demo of analyse. */
const reeksWhere = (reeks: string): Where[] => [{ reeks: { equals: reeks } }, { analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }]

/** De seizoenen waarin deze reeks gespeeld werd (nieuwste eerst). */
export async function seizoenenVanReeks(payload: Payload, reeks: string): Promise<string[]> {
  const res = await payload
    .findDistinct({ collection: 'matches', field: 'seizoen', where: { and: [...reeksWhere(reeks), { status: { equals: 'finished' } }] }, limit: 100 })
    .catch(() => ({ values: [] as { seizoen?: string | null }[] }))
  return [...new Set(res.values.map((v) => v.seizoen).filter((x): x is string => /^\d{4}-\d{4}$/.test(String(x ?? ''))))].sort().reverse()
}

/**
 * Het seizoen dat de rangschikking standaard toont: het lopende zodra er wedstrijden in gepland of
 * gespeeld zijn, anders het laatste dat gespeeld werd (in de zomer dus nog de eindstand).
 */
export async function seizoenVanReeks(payload: Payload, reeks: string, nu: Date = new Date()): Promise<string> {
  const lopend = seasonFromDate(nu)
  const n = await payload.count({ collection: 'matches', where: { and: [...reeksWhere(reeks), seizoenWhere(lopend)] } }).catch(() => ({ totalDocs: 0 }))
  if (n.totalDocs) return lopend
  const laatste = await payload
    .find({ collection: 'matches', where: { and: [...reeksWhere(reeks), { status: { equals: 'finished' } }] }, sort: '-date', depth: 0, limit: 1, select: { seizoen: true, date: true } })
    .catch(() => ({ docs: [] as { seizoen?: string | null; date?: string | null }[] }))
  const m = laatste.docs[0]
  return m ? m.seizoen || (m.date ? seasonFromDate(new Date(m.date)) : lopend) : lopend
}

/** Strafpunten waarmee een ploeg dit seizoen start (RVIO art. 28: wie weigert te stijgen, min zes). */
async function strafpuntenVan(payload: Payload, seizoen: string): Promise<Map<number, number>> {
  const res = await payload.find({ collection: 'seizoenen', where: { seizoen: { equals: seizoen } }, depth: 0, limit: 1, overrideAccess: true }).catch(() => ({ docs: [] }))
  return new Map(Object.entries((res.docs[0]?.strafpunten as Record<string, number> | null | undefined) ?? {}).map(([k, v]) => [Number(k), Number(v)]))
}

export type ReeksStand = { seizoen: string; standings: StandingRow[]; remaining: Map<number, number>; clinchCtx: ClinchContext }

/** De stand van één reeks in één seizoen (standaard het lopende, zie seizoenVanReeks). */
export async function buildReeksStandings(payload: Payload, reeks: string, seizoenIn?: string | null): Promise<ReeksStand> {
  const nu = await seizoenVanReeks(payload, reeks)
  const seizoen = seizoenIn || nu
  // De ploegen die nú in de reeks zitten horen enkel in de stand van het lopende seizoen; in een
  // vorig seizoen speelden er andere (stijgers en dalers), en die staan in de wedstrijden zelf.
  const teamsRes =
    seizoen === nu && seizoen === seasonFromDate(new Date())
      ? await payload
          .find({ collection: 'teams', where: { and: [{ reeks: { equals: reeks } }, competitionWhere()] }, depth: 0, limit: 200 })
          .catch(() => ({ docs: [] as { id: number }[] }))
      : { docs: [] as { id: number }[] }
  const teamIds = teamsRes.docs.map((t) => Number(t.id))

  const [alle, straf] = await Promise.all([
    payload
      .find({ collection: 'matches', where: { and: [...reeksWhere(reeks), seizoenWhere(seizoen)] }, depth: 0, limit: 1500, pagination: false })
      .catch(() => ({ docs: [] as Record<string, unknown>[] })),
    strafpuntenVan(payload, seizoen),
  ])
  const docs = alle.docs as unknown as Record<string, unknown>[]
  const open = docs.filter((m) => m.status !== 'finished')
  for (const m of open) for (const t of [rel(m.homeTeam), rel(m.awayTeam)]) if (t != null && !teamIds.includes(t)) teamIds.push(t)
  const { standings, standingsMatches } = await standingsUitWedstrijden(
    payload,
    docs.filter((m) => m.status === 'finished'),
    teamIds,
    { strafpunten: straf },
  )

  // Resterende (nog te spelen) wedstrijden per ploeg.
  const remaining = new Map<number, number>()
  const fixtures: ClinchContext['fixtures'] = []
  for (const m of open) {
    const homeId = rel(m.homeTeam)
    const awayId = rel(m.awayTeam)
    for (const tid of [homeId, awayId]) if (tid != null) remaining.set(tid, (remaining.get(tid) ?? 0) + 1)
    if (homeId != null && awayId != null) fixtures.push({ homeId, awayId, date: typeof m.date === 'string' ? m.date : null })
  }
  return { seizoen, standings, remaining, clinchCtx: { fixtures, results: standingsMatches } }
}

/**
 * De stand uit een lijst afgelopen wedstrijden: score uit de worpen (buildScoreboards) en forfaits
 * van het wedstrijdblad. Gedeeld door de reeksstand en de stand van een eindronde.
 */
export async function standingsUitWedstrijden(
  payload: Payload,
  finished: Record<string, unknown>[],
  teamIds: number[],
  opts: { gelijk?: Gelijkregel; strafpunten?: Map<number, number> } = {},
): Promise<{ standings: StandingRow[]; standingsMatches: StandingsMatch[] }> {
  const cards = await buildScoreboards(payload, finished as Parameters<typeof buildScoreboards>[1])
  const matchIds = finished.map((m) => (m as { id: number }).id)
  const sheetsRes = matchIds.length
    ? await payload
        .find({
          collection: 'matchsheets',
          where: { match: { in: matchIds } },
          depth: 0,
          pagination: false,
        })
        .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    : { docs: [] as Record<string, unknown>[] }
  const ffByMatch = new Map<number, string>()
  for (const s of sheetsRes.docs) {
    const mid = rel((s as { match?: unknown }).match)
    const u = (s as { forfait?: { uitslag?: string } }).forfait?.uitslag
    if (mid != null && u) ffByMatch.set(mid, u)
  }

  const standingsMatches: StandingsMatch[] = []
  for (const m of finished) {
    const id = (m as { id: number }).id
    const c = cards.get(id)
    if (!c) continue
    const homeId = rel((m as { homeTeam?: unknown }).homeTeam)
    const awayId = rel((m as { awayTeam?: unknown }).awayTeam)
    if (homeId == null || awayId == null) continue
    const date = (m as { date?: unknown }).date
    standingsMatches.push({
      homeId,
      awayId,
      homeGoals: c.score.home,
      awayGoals: c.score.away,
      forfait: resolveForfait(ffByMatch.get(id), c.score.home, c.score.away),
      ...(typeof date === 'string' ? { date } : {}),
    })
  }
  const standings = computeStandings(standingsMatches, teamIds, opts)
  return { standings, standingsMatches }
}
