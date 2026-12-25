// Simpele scoringsmodus (snelscoremodus): snelle doelpunten +1 (nekworp) / +2
// (rugworp), zoals in de tornooi-modus. Géén veldschema, géén worp-events.
//
// Deze data wordt los van de Throws-pipeline bewaard, op de match zelf
// (matches.simpleScore, een JSON-veld). buildMatchState telt ze mee in de
// stand zodat het publieke scorebord en de matchpagina ze tonen.
//
// Pure module — gedeeld door de match-engine en de simple-match-engine (voorkomt een circulaire import).

import { leesTestStand, type TestStand } from './testspelers'

export type SimpleSide = 'home' | 'away'

/**
 * Zoveel ms na de aftrap beschouwen we een niet-genoteerde wedstrijd als gespeeld: het live-bord
 * stopt met "auto-live" tonen, en supporters mogen de eindstand doorgeven (reportFinalResult).
 * Ruim genoeg voor de langste wedstrijden (2×30 min + rust + onderbrekingen + late aftrap).
 */
export const MATCH_ASSUMED_DONE_MS = 2 * 60 * 60 * 1000

export interface SimpleGoal {
  side: SimpleSide
  /** 1 = nekworp, 2 = rugworp. */
  points: 1 | 2
  half: number
  /** Klokstand (seconden) op het moment van het doelpunt. */
  clock: number
  /** Unix-tijdstempel (ms) — voor undo/volgorde. */
  ts: number
  /** Speler die scoorde — verplicht in de snel-scoren-modus (niet bij tornooien). */
  scorerId?: number
  /** Rugnummer + naam van de scorer, bewaard voor weergave op blad/tijdlijn. */
  scorerNumber?: number
  scorerName?: string
  /** Volgnummer van de testspeler (lib/testspelers.ts). Voor het publiek blijft het doelpunt anoniem. */
  test?: number
}

export interface SimpleScoreState {
  goals: SimpleGoal[]
  crosses: { home: number; away: number }
  /** Spelers, wissels en handtekeningen van een test; ontbreekt als niemand ermee aantekende. */
  test?: TestStand
}

export const EMPTY_SIMPLE_SCORE: SimpleScoreState = {
  goals: [],
  crosses: { home: 0, away: 0 },
}

/** Lees en normaliseer het simpleScore-veld van een match (tolereert null/ruw JSON). */
export function readSimpleScore(match: { simpleScore?: unknown } | null | undefined): SimpleScoreState {
  const raw = match?.simpleScore
  if (!raw || typeof raw !== 'object') return { goals: [], crosses: { home: 0, away: 0 } }
  const obj = raw as Partial<SimpleScoreState>
  const goals = Array.isArray(obj.goals)
    ? obj.goals
        .filter((g): g is SimpleGoal => Boolean(g) && (g.side === 'home' || g.side === 'away'))
        .map((g): SimpleGoal => ({
          side: g.side,
          points: g.points === 2 ? 2 : 1,
          half: Number(g.half) || 1,
          clock: Number(g.clock) || 0,
          ts: Number(g.ts) || 0,
          ...(Number.isFinite(Number(g.scorerId)) && Number(g.scorerId) > 0
            ? { scorerId: Number(g.scorerId) }
            : {}),
          ...(Number.isFinite(Number(g.scorerNumber)) ? { scorerNumber: Number(g.scorerNumber) } : {}),
          ...(typeof g.scorerName === 'string' && g.scorerName ? { scorerName: g.scorerName } : {}),
          ...(Number.isInteger(g.test) && g.test! >= 1 && g.test! < 100 ? { test: g.test } : {}),
        }))
    : []
  const crosses = {
    home: Math.max(0, Number(obj.crosses?.home) || 0),
    away: Math.max(0, Number(obj.crosses?.away) || 0),
  }
  const test = leesTestStand(obj.test)
  return { goals, crosses, ...(test ? { test } : {}) }
}

/**
 * Bouwt een simpleScore die exact op een vaste eindstand uitkomt (resultaat-import, forfait).
 * De app bewaart geen los scoreveld; de stand wordt uit simpleScore + worpen afgeleid — dus
 * zetten we X+Y losse doelpunten van 1 punt zodat de totaalstand klopt.
 */
export function buildFixedSimpleScore(home: number, away: number): SimpleScoreState {
  const goals: SimpleGoal[] = []
  let ts = 0
  for (let k = 0; k < home; k++) goals.push({ side: 'home', points: 1, half: 1, clock: 0, ts: ts++ })
  for (let k = 0; k < away; k++) goals.push({ side: 'away', points: 1, half: 1, clock: 0, ts: ts++ })
  return { goals, crosses: { home: 0, away: 0 } }
}

// De LIVE klokstand (seconden): clockSeconds is enkel de vastgezette basis bij de laatste
// pauze; terwijl de klok loopt moet de verstreken tijd sinds clockUpdatedAt erbij geteld
// worden. Zonder dit kreeg elk snelscore-doelpunt clock 0 (en dus minuut 0 in de tijdlijn).
export function liveClockSeconds(
  m: { clockRunning?: boolean | null; clockUpdatedAt?: string | null; clockSeconds?: number | null },
  nu: number = Date.now(),
): number {
  const base = m.clockSeconds ?? 0
  if (!m.clockRunning || !m.clockUpdatedAt) return base
  const elapsed = (nu - new Date(m.clockUpdatedAt).getTime()) / 1000
  return base + Math.max(0, elapsed)
}

/**
 * Het moment waarop de tik op het toestel gebeurde (`at` uit de wachtrij), begrensd: nooit in de
 * toekomst en nooit vóór de laatste klokwijziging. Een doelpunt dat offline bewaard werd en een
 * minuut later aankomt, krijgt zo toch de juiste minuut. Zonder (of met een onzinnig) `at`: nu.
 */
export function tikMoment(at: unknown, clockUpdatedAt?: string | null, nu: number = Date.now()): number {
  const t = typeof at === 'number' && Number.isFinite(at) ? at : nu
  const ondergrens = clockUpdatedAt ? new Date(clockUpdatedAt).getTime() : -Infinity
  return Math.min(nu, Math.max(t, ondergrens))
}

/** Helft-scores [helft1, helft2] per ploeg, afgeleid uit de simpele doelpunten. */
export function simpleHalfScores(state: SimpleScoreState): { home: [number, number]; away: [number, number] } {
  const out = { home: [0, 0] as [number, number], away: [0, 0] as [number, number] }
  for (const g of state.goals) {
    const idx = g.half >= 2 ? 1 : 0
    out[g.side][idx] += g.points
  }
  return out
}
