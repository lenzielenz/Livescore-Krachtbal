import { describe, expect, it } from 'vitest'

import { briefBezwaar, ingangVan, isJuni } from '@/lib/clubwissel'

describe('clubwissel: de brief van juni (decreet 24 juli 1996, art. 3)', () => {
  it('telt enkel met een poststempel in juni, niet in de toekomst en niet te oud', () => {
    expect(briefBezwaar('2027-06-01', '2027-06-12')).toBeNull()
    expect(briefBezwaar('2027-06-30', '2027-09-01')).toBeNull()
    // Tot de volgende zomer nog te verwerken, daarna niet meer.
    expect(briefBezwaar('2026-06-15', '2027-02-01')).toBeNull()
    expect(briefBezwaar('2026-06-15', '2027-06-02')).toContain('oud')
    expect(briefBezwaar('2027-05-31', '2027-06-12')).toContain('juni')
    expect(briefBezwaar('2027-07-01', '2027-07-12')).toContain('juni')
    expect(briefBezwaar('2027-06-20', '2027-06-12')).toContain('toekomst')
    expect(briefBezwaar('', '2027-06-12')).toContain('poststempel')
  })
  it('gaat in op 1 juli; een vrijgave meteen', () => {
    expect(ingangVan('juni', '2027-06-10', '2027-06-15')).toBe('2027-07-01')
    expect(ingangVan('juni', '2027-06-10', '2027-08-15')).toBe('2027-08-15')
    expect(ingangVan('vrij', null, '2026-12-25')).toBe('2026-12-25')
    expect([isJuni('2027-06-01'), isJuni('2027-07-01')]).toEqual([true, false])
  })
})
