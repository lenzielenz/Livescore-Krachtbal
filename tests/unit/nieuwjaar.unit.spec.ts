import { describe, expect, it } from 'vitest'

import { aftellen, feestjaar, isNieuwjaar, middernacht, vuurwerkOpPad } from '@/lib/nieuwjaar'
import { isFeestdagen, sneeuwActief } from '@/lib/sneeuw'

describe('nieuwjaarseditie', () => {
  it('van 27 december tot en met 10 januari', () => {
    expect(isNieuwjaar('2026-12-26')).toBe(false)
    expect(isNieuwjaar('2026-12-27')).toBe(true)
    expect(isNieuwjaar('2027-01-01')).toBe(true)
    expect(isNieuwjaar('2027-01-10')).toBe(true)
    expect(isNieuwjaar('2027-01-11')).toBe(false)
    expect(isNieuwjaar('2027-07-01')).toBe(false)
  })

  it('nooit samen met sneeuw, ook niet als het vriest', () => {
    for (const d of ['2026-12-27', '2026-12-31', '2027-01-01', '2027-01-10']) expect([isFeestdagen(d), sneeuwActief(d, -5)], d).toEqual([false, false])
    expect(sneeuwActief('2026-12-26', 8)).toBe(true)
    expect(sneeuwActief('2027-01-11', -5)).toBe(true)
  })

  it('het jaar dat we vieren', () => {
    expect(feestjaar('2026-12-29')).toBe(2027)
    expect(feestjaar('2027-01-03')).toBe(2027)
  })

  it('telt af tot middernacht in België', () => {
    expect(new Date(middernacht(2027)).toISOString()).toBe('2026-12-31T23:00:00.000Z')
    expect(aftellen(Date.parse('2026-12-29T23:30:00+01:00'), 2027)).toBe('Nog 3 dagen')
    expect(aftellen(Date.parse('2026-12-30T12:00:00+01:00'), 2027)).toBe('Nog 2 dagen')
    expect(aftellen(Date.parse('2026-12-31T00:00:00+01:00'), 2027)).toBe('Nog 24:00:00')
    expect(aftellen(Date.parse('2026-12-31T20:47:15+01:00'), 2027)).toBe('Nog 03:12:45')
    expect(aftellen(Date.parse('2026-12-31T23:59:59.400+01:00'), 2027)).toBe('Nog 00:00:01')
    expect(aftellen(middernacht(2027), 2027)).toBeNull()
  })

  it('geen vuurwerk over de stand van een match', () => {
    expect(vuurwerkOpPad('/')).toBe(true)
    expect(vuurwerkOpPad('/hub')).toBe(true)
    expect(vuurwerkOpPad('/match/12')).toBe(false)
    expect(vuurwerkOpPad('/kantine')).toBe(false)
    expect(vuurwerkOpPad('/rangschikking')).toBe(false)
  })
})
