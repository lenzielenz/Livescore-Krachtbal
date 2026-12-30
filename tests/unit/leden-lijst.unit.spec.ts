import { describe, expect, it } from 'vitest'

import { filterLeden, isLedenFilter, kaal, ledenStand, type LijstLid, telLeden } from '@/lib/leden-lijst'

const lid = (id: number, naam: string, x: Partial<LijstLid> = {}): LijstLid => ({ id, naam, nr: id, stand: 'ok', keuring: false, functies: [], zoek: kaal(`${naam} U18 Jongens`), ...x })
const leden = [lid(1, 'Jan Peeters'), lid(12, 'Zoë Baert', { stand: 'todo' }), lid(3, 'Jana Claes', { functies: ['coach'], keuring: true }), lid(4, 'Piet Jansen', { stand: 'wacht' })]
const zoek = (v: Partial<Parameters<typeof filterLeden>[1]>) => filterLeden(leden, { zoek: '', filter: 'alle', functie: null, ...v }).map((l) => l.id)

describe('de ledenlijst', () => {
  it('zoekt op het begin van elk woord, zonder accenten, en op rugnummer of ploeg', () => {
    expect(zoek({ zoek: 'jan' })).toEqual([1, 3, 4])
    expect(zoek({ zoek: 'jan pee' })).toEqual([1])
    expect(zoek({ zoek: 'zoe' })).toEqual([12])
    expect(zoek({ zoek: '12' })).toEqual([12])
    expect(zoek({ zoek: 'u18 cla' })).toEqual([3])
    expect(zoek({ zoek: 'xyz' })).toEqual([])
  })
  it('filters werken samen', () => {
    expect(zoek({ filter: 'todo' })).toEqual([12])
    expect(zoek({ filter: 'keuring' })).toEqual([3])
    expect(zoek({ functie: 'coach' })).toEqual([3])
    expect(zoek({ functie: 'coach', filter: 'todo' })).toEqual([])
  })
  it('telt per filter', () => {
    expect(telLeden(leden)).toEqual({ alle: 4, todo: 1, klaar: 0, wacht: 1, ok: 2, keuring: 1, lid: 0, inactief: 0 })
  })
  it('volledig is klaar, afgekeurd moet terug naar de club, wie weg is telt niet als werk', () => {
    expect(ledenStand('todo', true, 3)).toBe('todo')
    expect(ledenStand('todo', true, 0)).toBe('klaar')
    expect(ledenStand('fout', true, 0)).toBe('todo')
    expect(ledenStand('todo', false, 3)).toBe('inactief')
    expect(ledenStand('ok', true, 0)).toBe('ok')
  })
  it('kent enkel zijn eigen filters', () => {
    expect(isLedenFilter('todo')).toBe(true)
    expect(isLedenFilter('iets')).toBe(false)
  })
})
