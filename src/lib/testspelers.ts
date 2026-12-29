import type { SimpleGoal, SimpleScoreState, SimpleSide } from './simple-score'

// Testspelers in de supportersmodus. Daar noteert niemand wie scoort en zijn er geen wissels, want de meeste ploegen
// hebben er geen spelers. Wie het recht "Testspelers" heeft (/beheer/rechten), krijgt bij elke ploeg vijf spelers om
// het toch uit te proberen: een doelpunt aan een speler geven, wisselen, een speler bijzetten en nadien aftekenen.
//
// Ze staan NIET in de databank als speler. Hun id is negatief en alles zit in matches.simpleScore.test. Zo blijft een
// doelpunt voor iedereen anders anoniem, en komt er niets van in ledenlijsten, statistieken of het wedstrijdblad. De
// namen kan een tester zelf intikken: ze gaan daarom nooit mee in de publieke stand (buildMatchState), enkel in het
// antwoord aan wie het recht heeft. Puur: het aantekenscherm rekent er ook offline mee. De rechten staan in
// lib/testspelers-server.ts.

export const TEST_FUNCTIE = 'testspelers'
const NAMEN: Record<SimpleSide, string[]> = {
  home: ['Anna', 'Bram', 'Cas', 'Dina', 'Emiel'],
  away: ['Fons', 'Gitte', 'Hugo', 'Ilse', 'Jef'],
}
export const TEST_AANTAL = NAMEN.home.length
/** Reglement §4: vier op het veld en hoogstens vier wissels. */
export const TEST_MAX = 8
const OP_VELD = 4
/** Een wissel die zo snel teruggedraaid wordt, was een vergissing: dan blijft er niets van staan. */
export const TERUG_MS = 20_000

export const TEKENAARS = ['kapiteinThuis', 'kapiteinUit', 'scheidsrechter'] as const
export type Tekenaar = (typeof TEKENAARS)[number]

/** aan = krijgt ze vanzelf; uit = mag ze aanzetten (admin zonder het recht); null = ziet er niets van. */
export type TestRecht = 'aan' | 'uit' | null
/** `k` is het vaste volgnummer binnen de ploeg; rugnummer en naam mogen wijzigen. */
export type TestSpeler = { k: number; nr: number; naam: string }
export type TestKant = { spelers: TestSpeler[]; veld: number[]; kapitein: number }
export type TestWissel = { side: SimpleSide; uit: number; in: number; half: number; clock: number; ts: number }
export type TestTeken = { naam: string; beeld: string; op: string }
export type TestStand = { home: TestKant; away: TestKant; wissels: TestWissel[]; tekens: Partial<Record<Tekenaar, TestTeken>> }
export type TestDoel = { side: SimpleSide; k: number; punten: 1 | 2; half: number; clock: number; ts: number }
/** Wat het aantekenscherm en het aftekenen ervan nodig hebben. */
export type TestData = { stand: TestStand; doelen: TestDoel[] }

export const testId = (side: SimpleSide, k: number) => -(side === 'home' ? k : 100 + k)
/** Van id terug naar kant en volgnummer; null als het geen testspeler kan zijn. */
export function vanTestId(id: unknown): { side: SimpleSide; k: number } | null {
  const n = -Number(id)
  const side = n > 100 ? 'away' : 'home'
  const k = side === 'away' ? n - 100 : n
  return Number.isInteger(k) && k >= 1 && k < 100 ? { side, k } : null
}

const kant = (side: SimpleSide): TestKant => ({ spelers: NAMEN[side].map((naam, i) => ({ k: i + 1, nr: i + 1, naam })), veld: [1, 2, 3, 4], kapitein: 1 })
export const startStand = (): TestStand => ({ home: kant('home'), away: kant('away'), wissels: [], tekens: {} })

const heel = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && Number(v) >= min && Number(v) <= max
const schoneNaam = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 40) : '')
export const testNaam = (s: Pick<TestSpeler, 'nr' | 'naam'> | undefined) => (s ? s.naam || `Nr. ${s.nr}` : '?')
export const testSpeler = (stand: TestStand, side: SimpleSide, k: number) => stand[side].spelers.find((s) => s.k === k)

/** De spelers als gewone spelerslijst voor het aantekenscherm. */
export function testRoster(stand: TestStand, home: number, away: number) {
  return (['home', 'away'] as const).flatMap((side) => stand[side].spelers.map((s) => ({ id: testId(side, s.k), name: testNaam(s), shirtNumber: s.nr, teamId: side === 'home' ? home : away })))
}

/** Lees wat er bewaard is (ruwe JSON); undefined als er niets van testspelers in zit. */
export function leesTestStand(v: unknown): TestStand | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Partial<Record<keyof TestStand, unknown>>
  const lees = (side: SimpleSide): TestKant => {
    const x = (o[side] ?? {}) as Partial<TestKant>
    const spelers = (Array.isArray(x.spelers) ? x.spelers : []).filter((s) => s && heel(s.k, 1, 99) && heel(s.nr, 0, 999)).map((s) => ({ k: s.k, nr: s.nr, naam: schoneNaam(s.naam) }))
    if (spelers.length < OP_VELD || new Set(spelers.map((s) => s.k)).size !== spelers.length) return kant(side)
    const ks = spelers.map((s) => s.k)
    const veld = Array.isArray(x.veld) && x.veld.length === OP_VELD && new Set(x.veld).size === OP_VELD && x.veld.every((k) => ks.includes(k)) ? x.veld : ks.slice(0, OP_VELD)
    return { spelers, veld, kapitein: ks.includes(x.kapitein as number) ? (x.kapitein as number) : veld[0]! }
  }
  const wissels = (Array.isArray(o.wissels) ? (o.wissels as TestWissel[]) : [])
    .filter((w) => w && (w.side === 'home' || w.side === 'away') && heel(w.uit, 1, 99) && heel(w.in, 1, 99))
    .map((w) => ({ side: w.side, uit: w.uit, in: w.in, half: Number(w.half) || 1, clock: Number(w.clock) || 0, ts: Number(w.ts) || 0 }))
  const t = (o.tekens ?? {}) as Partial<Record<Tekenaar, TestTeken>>
  const tekens = Object.fromEntries(TEKENAARS.filter((w) => isBeeld(t[w]?.beeld)).map((w) => [w, { naam: schoneNaam(t[w]!.naam), beeld: t[w]!.beeld, op: String(t[w]!.op ?? '') }]))
  return { home: lees('home'), away: lees('away'), wissels, tekens }
}

export const testData = (s: Pick<SimpleScoreState, 'goals' | 'test'>): TestData => ({
  stand: s.test ?? startStand(),
  doelen: s.goals.filter((g): g is SimpleGoal & { test: number } => g.test != null).map((g) => ({ side: g.side, k: g.test, punten: g.points, half: g.half, clock: g.clock, ts: g.ts })),
})

/** Andere vier op het veld. Tijdens de wedstrijd is elk verschil een wissel; meteen terugdraaien wist die weer. */
export function zetVeld(stand: TestStand, side: SimpleSide, veld: number[], nu: { live: boolean; half: number; clock: number; ts: number }): TestStand {
  const ks = stand[side].spelers.map((s) => s.k)
  if (veld.length !== OP_VELD || new Set(veld).size !== OP_VELD || !veld.every((k) => ks.includes(k))) throw new Error(`Kies ${OP_VELD} verschillende spelers van deze ploeg.`)
  const was = stand[side].veld
  const eruit = was.filter((k) => !veld.includes(k))
  const erin = veld.filter((k) => !was.includes(k))
  let wissels = stand.wissels
  if (nu.live && eruit.length) {
    const i = wissels.map((w) => w.side).lastIndexOf(side)
    const l = wissels[i]
    wissels =
      l && eruit.length === 1 && l.uit === erin[0] && l.in === eruit[0] && nu.ts - l.ts < TERUG_MS
        ? wissels.filter((_, j) => j !== i)
        : [...wissels, ...eruit.map((uit, j) => ({ side, uit, in: erin[j]!, half: nu.half, clock: nu.clock, ts: nu.ts }))]
  }
  return { ...stand, [side]: { ...stand[side], veld }, wissels }
}

export function zetKapitein(stand: TestStand, side: SimpleSide, k: number): TestStand {
  if (!testSpeler(stand, side, k)) throw new Error('Die speler hoort niet bij deze ploeg.')
  return { ...stand, [side]: { ...stand[side], kapitein: k } }
}

/** Het laagste rugnummer dat nog vrij is. */
export function vrijTestNummer(k: TestKant): number {
  let n = 1
  while (k.spelers.some((s) => s.nr === n)) n++
  return n
}

/** Een speler bijzetten (zonder `k`) of zijn nummer en naam wijzigen. */
export function zetSpeler(stand: TestStand, side: SimpleSide, s: { k?: number | null; nr: unknown; naam: unknown }): TestStand {
  const lijst = stand[side].spelers
  const nr = Number(s.nr)
  if (s.nr === '' || !heel(nr, 0, 999)) throw new Error('Geef een rugnummer.')
  if (s.k != null && !lijst.some((x) => x.k === s.k)) throw new Error('Die speler hoort niet bij deze ploeg.')
  if (lijst.some((x) => x.nr === nr && x.k !== s.k)) throw new Error(`Nummer ${nr} is al bezet.`)
  if (s.k == null && lijst.length >= TEST_MAX) throw new Error(`Hoogstens ${TEST_MAX} spelers.`)
  const nieuw = { k: s.k ?? Math.max(...lijst.map((x) => x.k)) + 1, nr, naam: schoneNaam(s.naam) }
  return { ...stand, [side]: { ...stand[side], spelers: s.k == null ? [...lijst, nieuw] : lijst.map((x) => (x.k === s.k ? nieuw : x)) } }
}

/** Mag hij nog weg? Niet als hij op het veld staat, kapitein is of al meespeelde. */
export function kanWeg(d: TestData, side: SimpleSide, k: number): boolean {
  const p = d.stand[side]
  return p.spelers.some((s) => s.k === k) && !p.veld.includes(k) && p.kapitein !== k && !d.doelen.some((g) => g.side === side && g.k === k) && !d.stand.wissels.some((w) => w.side === side && (w.uit === k || w.in === k))
}
export function haalSpeler(d: TestData, side: SimpleSide, k: number): TestStand {
  if (!kanWeg(d, side, k)) throw new Error('Deze speler speelt mee en kan niet weg.')
  return { ...d.stand, [side]: { ...d.stand[side], spelers: d.stand[side].spelers.filter((s) => s.k !== k) } }
}

const isBeeld = (v: unknown): v is string => typeof v === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v) && v.length <= 90_000
export function zetTeken(stand: TestStand, wie: unknown, naam: unknown, beeld: unknown, op: string): TestStand {
  if (!TEKENAARS.includes(wie as Tekenaar)) throw new Error('Ongeldige ondertekenaar.')
  const w = wie as Tekenaar
  if (stand.tekens[w]) throw new Error('Deze handtekening staat er al.')
  if (!isBeeld(beeld)) throw new Error('Plaats eerst een handtekening.')
  return { ...stand, tekens: { ...stand.tekens, [w]: { naam: schoneNaam(naam), beeld, op } } }
}

export type TestRegel = { soort: 'doel' | 'wissel'; side: SimpleSide; half: number; clock: number; ts: number; tekst: string; punten?: 1 | 2 }
/** Elk doelpunt en elke wissel, in volgorde. */
export function testVerloop(d: TestData): TestRegel[] {
  const wie = (side: SimpleSide, k: number) => testNaam(testSpeler(d.stand, side, k))
  return [
    ...d.doelen.map((g): TestRegel => ({ soort: 'doel', side: g.side, half: g.half, clock: g.clock, ts: g.ts, punten: g.punten, tekst: wie(g.side, g.k) })),
    ...d.stand.wissels.map((w): TestRegel => ({ soort: 'wissel', side: w.side, half: w.half, clock: w.clock, ts: w.ts, tekst: `${wie(w.side, w.uit)} → ${wie(w.side, w.in)}` })),
  ].sort((a, b) => a.ts - b.ts)
}
