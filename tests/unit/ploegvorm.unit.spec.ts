import { describe, expect, it } from 'vitest'

import { ploegvorm } from '@/lib/ploegvorm'
import { perGroep, reeksGroep } from '@/lib/reeks-groepen'
import { COMPETITIE_REEKSEN } from '@/lib/reeksen'
import type { StandingsMatch } from '@/lib/standings'

const m = (date: string, homeId: number, awayId: number, homeGoals: number, awayGoals: number, forfait: StandingsMatch['forfait'] = 'none'): StandingsMatch => ({ date, homeId, awayId, homeGoals, awayGoals, forfait })

describe('ploegvorm', () => {
  it('de laatste uitslagen op datum, thuis en uit, recentste achteraan', () => {
    const w = [m('2026-10-03', 1, 2, 10, 4), m('2026-09-26', 3, 1, 9, 2), m('2026-10-10', 1, 3, 5, 5), m('2026-10-11', 2, 3, 1, 0)]
    expect(ploegvorm(w, 1)).toEqual(['V', 'W', 'G'])
    expect(ploegvorm(w, 1, 2)).toEqual(['W', 'G'])
    expect(ploegvorm(w, 9)).toEqual([])
  })
  it('een forfait telt voor wie het gaf als verlies, een dubbel voor allebei', () => {
    const w = [m('2026-10-03', 1, 2, 0, 30, 'home'), m('2026-10-10', 2, 1, 0, 0, 'both')]
    expect(ploegvorm(w, 1)).toEqual(['V', 'V'])
    expect(ploegvorm(w, 2)).toEqual(['W', 'V'])
  })
})

describe('reeksen per groep', () => {
  it('elke reeks zit in precies één groep', () => {
    expect([reeksGroep('1NAH'), reeksGroep('2NAHB'), reeksGroep('RDB'), reeksGroep('U16MA'), reeksGroep('U12')]).toEqual(['heren', 'heren', 'dames', 'jeugd', 'jeugd'])
    expect(perGroep(COMPETITIE_REEKSEN).flatMap((g) => g.reeksen).length).toBe(COMPETITIE_REEKSEN.length)
    expect(perGroep([{ value: 'LD', label: 'Landelijke Dames' }]).map((g) => g.titel)).toEqual(['Dames'])
  })
})
