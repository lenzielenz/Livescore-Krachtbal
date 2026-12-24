import { describe, expect, it } from 'vitest'

import { LEEG_PROFIEL, vulAutomatisch, type PlanWedstrijd } from '@/lib/scheidsrechter-planning'
import { aantalVelden, langsteReeks, verdeelVelden } from '@/lib/velden'

const UUR = 3_600_000
const START = Date.parse('2027-01-09T08:00:00Z') // zaterdag 9 u
const w = (matchId: number, uur: number, extra: Partial<PlanWedstrijd> = {}): PlanWedstrijd => ({ matchId, dag: '2027-01-09', aftrap: START + uur * UUR, clubs: [1, 2], scheidsrechter: null, baan: 'v1', ...extra })
const an = { id: 7, naam: 'An', profiel: LEEG_PROFIEL }
const bob = { id: 8, naam: 'Bob', profiel: LEEG_PROFIEL }
const heleDag = { '7|2027-01-09': { voormiddag: 'ja', namiddag: 'ja' }, '8|2027-01-09': { voormiddag: 'ja', namiddag: 'ja' } } as const

describe('velden', () => {
  it('verdeelt over de velden en meldt als er een te weinig is', () => {
    const l = [w(1, 0), w(2, 0), w(3, 2), w(4, 2), w(5, 2.5)]
    expect([...verdeelVelden(l, 2)]).toEqual([
      [1, { veld: 1, dubbel: false }],
      [2, { veld: 2, dubbel: false }],
      [3, { veld: 1, dubbel: false }],
      [4, { veld: 2, dubbel: false }],
      [5, { veld: 1, dubbel: true }],
    ])
    expect([...verdeelVelden(l, 3).values()].some((x) => x.dubbel)).toBe(false)
    expect([aantalVelden(null), aantalVelden(0), aantalVelden(99), aantalVelden('3')]).toEqual([1, 1, 6, 3])
  })

  it('hoeveel na elkaar kan iemand fluiten?', () => {
    const veld = [w(1, 0), w(2, 2), w(3, 4), w(4, 6)]
    expect(langsteReeks(veld, an, [], heleDag)).toEqual({ matchIds: [1, 2, 3, 4], kan: 4 })
    expect(langsteReeks(veld, an, [], heleDag, 2).matchIds).toEqual([1, 2])
    // Voormiddag niet: de reeks begint na de middag.
    expect(langsteReeks(veld, an, [], { '7|2027-01-09': { voormiddag: 'nee', namiddag: 'ja' } })).toEqual({ matchIds: [3, 4], kan: 2 })
    // Iemand anders staat er al tussen; en hoogstens twee per dag.
    expect(langsteReeks([veld[0], { ...veld[1], scheidsrechter: 8 }, veld[2], veld[3]], an, [], heleDag).matchIds).toEqual([3, 4])
    expect(langsteReeks(veld, { ...an, profiel: { ...LEEG_PROFIEL, maxPerDag: 2 } }, [], heleDag).matchIds).toEqual([1, 2])
    // Hij heeft er al twee: met hoogstens twee na elkaar komt de derde er niet bij, van voren noch van achteren.
    const zijn = (l: PlanWedstrijd[], ...ids: number[]) => l.map((x) => (ids.includes(x.matchId) ? { ...x, scheidsrechter: 7 } : x))
    expect(langsteReeks(zijn(veld, 1, 2), an, zijn(veld, 1, 2).slice(0, 2), heleDag, 2).matchIds).toEqual([1, 2])
    expect(langsteReeks(zijn(veld, 3, 4), an, zijn(veld, 3, 4).slice(2), heleDag, 2).matchIds).toEqual([1])
    expect(langsteReeks(zijn(veld, 1), an, zijn(veld, 1).slice(0, 1), heleDag, 3).matchIds).toEqual([1, 2, 3])
    // Staat hij die dag elders, dan is er tijd nodig om te rijden.
    expect(langsteReeks(veld, an, [w(9, 0, { clubs: [5, 6], baan: 'x', scheidsrechter: 7 })], heleDag).matchIds).toEqual([3, 4])
    expect(langsteReeks(veld, { ...an, club: 2 }, [], heleDag).matchIds).toEqual([])
  })

  it('automatisch vullen houdt iemand op zijn veld, tot het gekozen aantal', () => {
    const l = [w(1, 0), w(2, 2), w(3, 4), w(4, 6), w(5, 0, { baan: 'v2' }), w(6, 2, { baan: 'v2' }), w(7, 4, { baan: 'v2' }), w(8, 6, { baan: 'v2' })]
    const uit = vulAutomatisch(l, [an, bob], { beschikbaar: heleDag, naElkaar: 4 }).map((x) => x.scheidsrechter)
    expect(new Set(uit.slice(0, 4)).size).toBe(1)
    expect(new Set(uit.slice(4)).size).toBe(1)
    const twee = vulAutomatisch(l.slice(0, 4), [an, bob], { beschikbaar: heleDag, naElkaar: 2 }).map((x) => x.scheidsrechter)
    expect(twee[0]).toBe(twee[1])
    expect(twee[2]).toBe(twee[3])
    expect(twee[1]).not.toBe(twee[2])
  })
})
