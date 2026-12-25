import { describe, it, expect } from 'vitest'

import { categoryConfig } from '@/lib/categories'
import { throwsAllowed } from '@/lib/krachtbal-rules'
import {
  isAdultReeks,
  krachtbalKleur,
  reeksCategorie,
  reeksHalfDurationSeconds,
  voorgiftPunten,
} from '@/lib/reeksen'

describe('worpaantal per categorie (RCVK 2026, §6.8)', () => {
  it('t/m U14 vier worpen (drie op de tegenhelft)', () => {
    for (const c of ['U12', 'U14'] as const) expect([throwsAllowed(c, 'own'), throwsAllowed(c, 'opponent')]).toEqual([4, 3])
  })
  it('vanaf U16 drie worpen (twee op de tegenhelft), jongens en meisjes', () => {
    for (const c of ['U16', 'U18', 'U20', 'senioren'] as const) expect([throwsAllowed(c, 'own'), throwsAllowed(c, 'opponent')]).toEqual([3, 2])
  })
  it('U16 houdt wel de jeugd-speelduur van 2 × 20 minuten', () => {
    expect(categoryConfig('U16').halfDurationSeconds).toBe(20 * 60)
    expect(categoryConfig('U18').halfDurationSeconds).toBe(25 * 60)
  })
})

describe('nieuwe reeksen seizoen 2026-2027 (RHC, U12A/B, U14JA/B, U16MA/B)', () => {
  it('RHC is een volwassen regionale herenreeks, zoals RHA/RHB', () => {
    expect(reeksCategorie('RHC')).toBe('senioren')
    expect(krachtbalKleur('RHC')).toBe('wit')
    expect(isAdultReeks('RHC')).toBe(true)
    expect(reeksHalfDurationSeconds('RHC')).toBe(25 * 60)
  })
  it('U12A/U12B blijven jeugd (U12), gele bal, 2×20 min', () => {
    for (const r of ['U12A', 'U12B'] as const) {
      expect(reeksCategorie(r)).toBe('U12')
      expect(krachtbalKleur(r)).toBe('geel')
      expect(isAdultReeks(r)).toBe(false)
      expect(reeksHalfDurationSeconds(r)).toBe(20 * 60)
    }
  })
  it('U14JA/U14JB blijven jeugd (U14), gele bal, 2×20 min', () => {
    for (const r of ['U14JA', 'U14JB'] as const) {
      expect(reeksCategorie(r)).toBe('U14')
      expect(krachtbalKleur(r)).toBe('geel')
      expect(reeksHalfDurationSeconds(r)).toBe(20 * 60)
    }
  })
  it('U16MA/U16MB blijven jeugd (U16), blauwe bal, 2×20 min', () => {
    for (const r of ['U16MA', 'U16MB'] as const) {
      expect(reeksCategorie(r)).toBe('U16')
      expect(krachtbalKleur(r)).toBe('blauw')
      expect(reeksHalfDurationSeconds(r)).toBe(20 * 60)
    }
  })
})

describe('voorgiftPunten (beker: 3 ptn per reeksverschil, max 6)', () => {
  it('geen verschil → 0', () => {
    expect(voorgiftPunten('1NAH', '1NAD')).toBe(0) // beide rang 1
  })
  it('één reeks verschil → 3', () => {
    expect(voorgiftPunten('1NAH', '2NAH')).toBe(3)
  })
  it('twee reeksen verschil → 6', () => {
    expect(voorgiftPunten('1NAH', 'LH')).toBe(6)
  })
  it('drie of meer verschil → geplafonneerd op 6', () => {
    expect(voorgiftPunten('1NAH', 'RHA')).toBe(6)
  })
  it('niet-geordende reeks (beker/recreatief) → 0', () => {
    expect(voorgiftPunten('1NAH', 'beker')).toBe(0)
  })
})
