import type { SimpleGoal, SimpleScoreState, SimpleSide } from './simple-score'

// Testspelers in de supportersmodus. Daar noteert niemand wie scoort en zijn er geen wissels, want de meeste ploegen
// hebben er geen spelers. Wie het recht "Testspelers" heeft (/beheer/rechten), krijgt bij elke ploeg vijf vaste namen om
// het toch uit te proberen: een doelpunt aan een speler geven, wisselen, een nieuwe kapitein kiezen.
//
// Ze staan NIET in de databank. Hun id is negatief en wat ermee gebeurt zit in matches.simpleScore, naast het gewone
// doelpunt. Zo blijft een doelpunt voor iedereen anders anoniem, en komt er niets van in ledenlijsten, statistieken,
// topscorers of het wedstrijdblad. Puur: geen databank (die staat in lib/testspelers-server.ts).

export const TEST_FUNCTIE = 'testspelers'
const NAMEN: Record<SimpleSide, string[]> = {
  home: ['Anna', 'Bram', 'Cas', 'Dina', 'Emiel'],
  away: ['Fons', 'Gitte', 'Hugo', 'Ilse', 'Jef'],
}
export const TEST_AANTAL = NAMEN.home.length
const OP_VELD = 4

/** aan = krijgt ze vanzelf; uit = mag ze aanzetten (admin zonder het recht); null = ziet er niets van. */
export type TestRecht = 'aan' | 'uit' | null
export type TestKant = { veld: number[]; kapitein: number }
export type TestWissel = { side: SimpleSide; uit: number; in: number; half: number; clock: number; ts: number }
export type TestStand = { home: TestKant; away: TestKant; wissels: TestWissel[] }

export const testId = (side: SimpleSide, nr: number) => -(side === 'home' ? nr : 10 + nr)
/** Van id terug naar kant en rugnummer; null als het geen testspeler is. */
export function vanTestId(id: unknown): { side: SimpleSide; nr: number } | null {
  const n = -Number(id)
  const side = n > 10 ? 'away' : 'home'
  const nr = side === 'away' ? n - 10 : n
  return Number.isInteger(nr) && nr >= 1 && nr <= TEST_AANTAL ? { side, nr } : null
}
export const testNaam = (side: SimpleSide, nr: number) => NAMEN[side][nr - 1] ?? `Test ${nr}`

/** De tien testspelers als gewone spelerslijst voor het aantekenscherm. */
export function testRoster(home: number, away: number) {
  return (['home', 'away'] as const).flatMap((side) => NAMEN[side].map((name, i) => ({ id: testId(side, i + 1), name, shirtNumber: i + 1, teamId: side === 'home' ? home : away })))
}

const START = (): TestKant => ({ veld: [1, 2, 3, 4], kapitein: 1 })
export const startStand = (): TestStand => ({ home: START(), away: START(), wissels: [] })

const isNr = (v: unknown): v is number => Number.isInteger(v) && Number(v) >= 1 && Number(v) <= TEST_AANTAL
const isVeld = (v: unknown): v is number[] => Array.isArray(v) && v.length === OP_VELD && v.every(isNr) && new Set(v).size === OP_VELD

/** Lees wat er bewaard is (ruwe JSON); undefined als er niets van testspelers in zit. */
export function leesTestStand(v: unknown): TestStand | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Partial<Record<keyof TestStand, unknown>>
  const kant = (k: unknown): TestKant => {
    const x = (k ?? {}) as Partial<TestKant>
    return { veld: isVeld(x.veld) ? x.veld : START().veld, kapitein: isNr(x.kapitein) ? x.kapitein : 1 }
  }
  const wissels = (Array.isArray(o.wissels) ? (o.wissels as TestWissel[]) : [])
    .filter((w) => w && (w.side === 'home' || w.side === 'away') && isNr(w.uit) && isNr(w.in))
    .map((w) => ({ side: w.side, uit: w.uit, in: w.in, half: Number(w.half) || 1, clock: Number(w.clock) || 0, ts: Number(w.ts) || 0 }))
  return { home: kant(o.home), away: kant(o.away), wissels }
}

/** Andere vier op het veld. Tijdens de wedstrijd is elk verschil een wissel. */
export function zetVeld(stand: TestStand, side: SimpleSide, veld: number[], nu: { live: boolean; half: number; clock: number; ts: number }): TestStand {
  if (!isVeld(veld)) throw new Error(`Kies ${OP_VELD} verschillende testspelers.`)
  const was = stand[side].veld
  const eruit = was.filter((n) => !veld.includes(n))
  const erin = veld.filter((n) => !was.includes(n))
  const bij = nu.live ? eruit.map((uit, i) => ({ side, uit, in: erin[i]!, half: nu.half, clock: nu.clock, ts: nu.ts })) : []
  return { ...stand, [side]: { ...stand[side], veld }, wissels: [...stand.wissels, ...bij] }
}

export type TestRegel = { soort: 'doel' | 'wissel'; side: SimpleSide; half: number; clock: number; ts: number; punten?: 1 | 2; nr?: number; uit?: number; in?: number }
/** Wat het aantekenscherm ervan nodig heeft: wie staat er, wie is kapitein, en wat gebeurde er. */
export type TestZicht = { veld: Record<SimpleSide, number[]>; kapitein: Record<SimpleSide, number>; verloop: TestRegel[] }

/** Null zolang niemand met testspelers aantekende: het publiek krijgt er dan ook niets van mee. */
export function testZicht(s: Pick<SimpleScoreState, 'goals' | 'test'>): TestZicht | null {
  const doelen = s.goals.filter((g): g is SimpleGoal & { test: number } => g.test != null)
  if (!s.test && !doelen.length) return null
  const t = s.test ?? startStand()
  const verloop: TestRegel[] = [
    ...doelen.map((g): TestRegel => ({ soort: 'doel', side: g.side, half: g.half, clock: g.clock, ts: g.ts, punten: g.points, nr: g.test })),
    ...t.wissels.map((w): TestRegel => ({ soort: 'wissel', ...w })),
  ]
  return {
    veld: { home: t.home.veld.map((n) => testId('home', n)), away: t.away.veld.map((n) => testId('away', n)) },
    kapitein: { home: testId('home', t.home.kapitein), away: testId('away', t.away.kapitein) },
    verloop: verloop.sort((a, b) => a.ts - b.ts),
  }
}
