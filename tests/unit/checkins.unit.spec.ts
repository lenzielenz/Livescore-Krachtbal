import { describe, it, expect } from 'vitest'

import { countUniqueVisitors, sanitizeCheckins } from '@/lib/checkins'

describe('sanitizeCheckins', () => {
  it('weert rommel en dedupliceert op match-id', () => {
    const r = sanitizeCheckins([{ m: 5, d: '2026-06-16' }, { m: 5, d: 'x' }, { m: 0 }, { n: 1 }, 'foo'])
    expect(r).toHaveLength(1)
    expect(r[0].m).toBe(5)
  })
  it('niet-array → leeg', () => expect(sanitizeCheckins(null)).toEqual([]))
})

describe('countUniqueVisitors', () => {
  it('telt één bezoeker slechts één keer, ook bij meerdere wedstrijden', () => {
    const visitors = countUniqueVisitors([
      [{ m: 12, d: 'x' }, { m: 13, d: 'x' }],
      [{ m: 13, d: 'x' }],
      [{ m: 99, d: 'x' }],
      null,
    ], [12, 13])
    expect(visitors).toBe(2)
  })

  it('telt check-ins van andere weekends niet mee', () => {
    expect(countUniqueVisitors([[{ m: 8, d: 'x' }]], [12, 13])).toBe(0)
  })
})
