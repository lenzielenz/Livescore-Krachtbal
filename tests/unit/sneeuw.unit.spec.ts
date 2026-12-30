import { describe, it, expect } from 'vitest'

import { isFeestdagen, sneeuwActief, sneeuwOpPad } from '@/lib/sneeuw'

describe('sneeuw', () => {
  it('kersttijd: 1 t.e.m. 26 december, daarna is het de nieuwjaarseditie', () => {
    expect(isFeestdagen('2026-11-30')).toBe(false)
    expect(isFeestdagen('2026-12-01')).toBe(true)
    expect(isFeestdagen('2026-12-25')).toBe(true)
    expect(isFeestdagen('2026-12-26')).toBe(true)
    expect(isFeestdagen('2026-12-27')).toBe(false)
    expect(isFeestdagen('2027-01-01')).toBe(false)
  })
  it('na de nieuwjaarseditie enkel bij vorst', () => {
    expect(sneeuwActief('2027-01-15', 3)).toBe(false)
    expect(sneeuwActief('2027-01-15', -0.4)).toBe(true)
    expect(sneeuwActief('2027-01-15', null)).toBe(false)
    expect(sneeuwActief('2026-12-22', 9)).toBe(true)
  })
  it('niet op het aantekenscherm en de cast-tv', () => {
    expect(sneeuwOpPad('/')).toBe(true)
    expect(sneeuwOpPad('/tornooi/beker/BHH')).toBe(true)
    expect(sneeuwOpPad('/scorekeeper/12')).toBe(false)
    expect(sneeuwOpPad('/cast-tv')).toBe(false)
  })
})
