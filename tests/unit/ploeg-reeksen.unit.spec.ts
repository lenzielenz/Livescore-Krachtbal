import { describe, expect, it } from 'vitest'

import { leesVroeger, naamInReeks, namenVan, schrijfVroeger } from '@/lib/ploeg-reeksen'
import { eigenPloegen } from '@/lib/ploegen-verdelen'

const p = { name: 'KBK Ichtegem 1', reeks: 'U12-1', vroeger: '2026-2027|U12A|KBK Ichtegem A' }

describe('een ploeg die van reeks verandert', () => {
  it('heet in de oude reeks zoals toen, en anders zoals nu', () => {
    expect(naamInReeks(p, 'U12A')).toBe('KBK Ichtegem A')
    expect(naamInReeks(p, 'U12A', '2025-2026')).toBe('KBK Ichtegem 1')
    expect(naamInReeks(p, 'U12-1')).toBe('KBK Ichtegem 1')
    expect(namenVan(p)).toEqual([{ naam: 'KBK Ichtegem 1', reeks: 'U12-1' }, { naam: 'KBK Ichtegem A', reeks: 'U12A' }])
  })
  it('schrijven en lezen horen bij elkaar', () => {
    expect(leesVroeger({ vroeger: schrijfVroeger(leesVroeger(p)) })).toEqual([{ seizoen: '2026-2027', reeks: 'U12A', naam: 'KBK Ichtegem A' }])
    expect(leesVroeger({})).toEqual([])
  })
})

describe('de ploegen van de eigen club', () => {
  it('van jong naar oud en zonder de clubnaam', () => {
    const l = eigenPloegen([
      { id: 3, name: 'KBC St. Michiels', reeks: '1NAH', category: 'senioren' },
      { id: 1, name: 'KBC St. Michiels', reeks: 'U14JA', category: 'U14' },
      { id: 2, name: 'KBC St. Michiels', reeks: null, category: 'U12' },
    ])
    expect(l.map((x) => x.id)).toEqual([2, 1, 3])
    expect(l[1]!.naam).not.toContain('Michiels')
  })
})
