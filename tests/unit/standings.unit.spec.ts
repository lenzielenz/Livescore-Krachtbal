import { describe, it, expect } from 'vitest'

import { computeStandings, forfaitFromScore, forfaitFromUitslag, forfaitScore, isForfaitScore, resolveForfait, type StandingsMatch } from '@/lib/standings'

const m = (homeId: number, awayId: number, hg: number, ag: number, forfait: StandingsMatch['forfait'] = 'none'): StandingsMatch => ({
  homeId,
  awayId,
  homeGoals: hg,
  awayGoals: ag,
  forfait,
})

describe('forfaitScore (vaste forfait-uitslag)', () => {
  it('thuis gaf forfait → 0–30; bezoekers → 30–0; dubbel → 0–0', () => {
    expect(forfaitScore('thuis')).toEqual({ home: 0, away: 30 })
    expect(forfaitScore('uit')).toEqual({ home: 30, away: 0 })
    expect(forfaitScore('dubbel')).toEqual({ home: 0, away: 0 })
  })
  it('geen forfait → null', () => {
    expect(forfaitScore('geen')).toBeNull()
    expect(forfaitScore(undefined)).toBeNull()
  })
})

describe('forfaitFromUitslag', () => {
  it('vertaalt de wedstrijdblad-aanduiding', () => {
    expect(forfaitFromUitslag('thuis')).toBe('home')
    expect(forfaitFromUitslag('uit')).toBe('away')
    expect(forfaitFromUitslag('dubbel')).toBe('both')
    expect(forfaitFromUitslag('geen')).toBe('none')
    expect(forfaitFromUitslag(undefined)).toBe('none')
  })
})

describe('isForfaitScore', () => {
  it('herkent 30–0 en 0–30 als forfait', () => {
    expect(isForfaitScore(30, 0)).toBe(true)
    expect(isForfaitScore(0, 30)).toBe(true)
  })
  it('herkent een gewone uitslag niet als forfait', () => {
    expect(isForfaitScore(26, 32)).toBe(false)
    expect(isForfaitScore(0, 0)).toBe(false)
    expect(isForfaitScore(30, 1)).toBe(false)
  })
})

describe('forfaitFromScore', () => {
  it('herkent 0–30 als thuis-forfait en 30–0 als uit-forfait', () => {
    expect(forfaitFromScore(0, 30)).toBe('home')
    expect(forfaitFromScore(30, 0)).toBe('away')
  })
  it('een gewone uitslag, ook 0–0, is geen forfait', () => {
    expect(forfaitFromScore(26, 32)).toBe('none')
    expect(forfaitFromScore(0, 0)).toBe('none')
  })
})

describe('resolveForfait', () => {
  it('het wedstrijdblad is leidend, ook als de score toevallig geen forfait-patroon heeft', () => {
    expect(resolveForfait('thuis', 12, 8)).toBe('home')
    expect(resolveForfait('dubbel', 12, 8)).toBe('both')
  })
  it('zonder wedstrijdblad valt terug op het forfait-patroon in de score', () => {
    expect(resolveForfait(undefined, 0, 30)).toBe('home')
    expect(resolveForfait(undefined, 30, 0)).toBe('away')
    expect(resolveForfait(undefined, 12, 8)).toBe('none')
  })
})

describe('computeStandings (winst 4 · gelijk 3 · verlies 2 · forfait 0)', () => {
  it('winst geeft 4, verlies 2', () => {
    const [first, second] = computeStandings([m(1, 2, 10, 6)])
    expect(first.teamId).toBe(1)
    expect(first).toMatchObject({ won: 1, lost: 0, points: 4, goalsFor: 10, goalsAgainst: 6, diff: 4 })
    expect(second).toMatchObject({ teamId: 2, lost: 1, points: 2, diff: -4 })
  })

  it('gelijkspel geeft elk 3', () => {
    const rows = computeStandings([m(1, 2, 8, 8)])
    expect(rows.every((r) => r.points === 3 && r.drawn === 1)).toBe(true)
  })

  it('forfait: forfaiter 0, tegenstander wint (4)', () => {
    const rows = computeStandings([m(1, 2, 0, 0, 'home')])
    const t1 = rows.find((r) => r.teamId === 1)!
    const t2 = rows.find((r) => r.teamId === 2)!
    expect(t1).toMatchObject({ forfaits: 1, points: 0, won: 0, lost: 0 })
    expect(t2).toMatchObject({ won: 1, points: 4 })
  })

  it('dubbel forfait: beide 0 punten', () => {
    const rows = computeStandings([m(1, 2, 0, 0, 'both')])
    expect(rows.every((r) => r.points === 0 && r.forfaits === 1)).toBe(true)
  })

  it('30–0 zonder wedstrijdblad (federatie-import) telt als forfait, niet als gewoon verlies', () => {
    // Zonder resolveForfait zou dit een gewone 30–0-overwinning zijn: forfaiteerder krijgt dan
    // ten onrechte 2 punten (verlies) i.p.v. 0 (forfait).
    const forfait = resolveForfait(undefined, 30, 0)
    const rows = computeStandings([m(1, 2, 30, 0, forfait)])
    const t1 = rows.find((r) => r.teamId === 1)!
    const t2 = rows.find((r) => r.teamId === 2)!
    expect(t1).toMatchObject({ won: 1, points: 4 })
    expect(t2).toMatchObject({ forfaits: 1, points: 0, lost: 0 })
  })

  it('gelijke punten: eerst de meeste zeges, dan pas het doelverschil (RVIO art. 29)', () => {
    const w = (homeId: number, awayId: number, homeGoals: number, awayGoals: number) => ({ homeId, awayId, homeGoals, awayGoals, forfait: 'none' as const })
    // Ploeg 1: 1 zege, 1 verlies = 6 punten. Ploeg 2: 2 gelijke = 6 punten, met een beter doelverschil.
    const t = computeStandings([w(1, 3, 10, 9), w(1, 4, 0, 30), w(2, 3, 5, 5), w(2, 4, 8, 8)])
    expect(t.filter((r) => r.points === 6).map((r) => r.teamId)).toEqual([1, 2])
  })

  it('nacompetitie: gelijke punten met de onderlinge duels (RCVK item 35)', () => {
    const w = (homeId: number, awayId: number, homeGoals: number, awayGoals: number) => ({ homeId, awayId, homeGoals, awayGoals, forfait: 'none' as const })
    // 1 en 2 staan gelijk op zes; 2 won het onderlinge duel, 1 heeft het beste doelverschil.
    const m = [w(2, 1, 6, 5), w(1, 3, 40, 0), w(4, 2, 9, 1), w(4, 3, 2, 1)]
    expect(computeStandings(m).map((r) => r.teamId)).toEqual([4, 1, 2, 3])
    expect(computeStandings(m, [], { gelijk: 'nacompetitie' }).map((r) => r.teamId)).toEqual([4, 2, 1, 3])
  })

  it('trekt strafpunten af', () => {
    const t = computeStandings([{ homeId: 1, awayId: 2, homeGoals: 9, awayGoals: 1, forfait: 'none' }], [], { strafpunten: new Map([[1, 6]]) })
    expect(t.map((r) => [r.teamId, r.points])).toEqual([[2, 2], [1, -2]])
    expect(t[1]!.strafpunten).toBe(6)
  })

  it('sorteert op punten, dan doelsaldo, dan doelpunten voor', () => {
    // 1 en 3 winnen (4 ptn): 1 heeft beter saldo (+8 vs +2). 2 en 4 verliezen (2 ptn):
    // 4 heeft beter saldo (−2 vs −8). Dus: 1, 3, 4, 2.
    const table = computeStandings([m(1, 2, 12, 4), m(3, 4, 8, 6)], [1, 2, 3, 4])
    expect(table.map((r) => r.teamId)).toEqual([1, 3, 4, 2])
    expect(table[0].points).toBe(4)
  })

  it('neemt ploegen zonder wedstrijden mee (0 op alles)', () => {
    const table = computeStandings([], [5, 6])
    expect(table).toHaveLength(2)
    expect(table.every((r) => r.played === 0 && r.points === 0)).toBe(true)
  })
})
