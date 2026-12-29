import { describe, expect, it } from 'vitest'

import { isHoger, metTest, mogelijkeReeksen, seizoenSlot, slotBezwaren, type SlotPloeg, type SlotReeks } from '@/lib/seizoen'
import type { StandingRow, StandingsMatch } from '@/lib/standings'

const rij = (teamId: number, points: number): StandingRow => ({ teamId, played: 10, won: 0, drawn: 0, lost: 0, forfaits: 0, goalsFor: 0, goalsAgainst: 0, diff: 0, points })
/** Reeks met deze ploegen, op volgorde, telkens twee punten verschil. */
const reeks = (code: string, ids: number[], over: Partial<SlotReeks> = {}): SlotReeks => ({ reeks: code, stand: ids.map((id, i) => rij(id, 40 - i * 2)), open: 0, testen: [], ...over })
/** Ploeg 101 hoort bij club 1, 201 bij club 2 … (honderdtal = club). */
const ploegen = (ids: number[]) => new Map<number, SlotPloeg>(ids.map((id) => [id, { teamId: id, naam: `P${id}`, clubId: Math.floor(id / 100) }]))
const test = (homeId: number, awayId: number, h: number, a: number): StandingsMatch => ({ homeId, awayId, homeGoals: h, awayGoals: a, forfait: 'none' })
const naarVan = (v: ReturnType<typeof seizoenSlot>, id: number) => v.flatMap((r) => r.rijen).find((x) => x.teamId === id)?.naar

describe('seizoenSlot — stijgers en dalers (RVIO art. 28, RCVK item 35)', () => {
  it('de kampioen stijgt en de laatste zakt', () => {
    const v = seizoenSlot([reeks('1NAH', [101, 201, 301]), reeks('2NAH', [401, 501, 601])], ploegen([101, 201, 301, 401, 501, 601]))
    expect(v[0]).toMatchObject({ kampioen: 101, stijgt: [], daalt: [301] })
    expect(v[1]).toMatchObject({ kampioen: 401, stijgt: [401], daalt: [] })
    expect(naarVan(v, 301)).toBe('2NAH')
    expect(naarVan(v, 401)).toBe('1NAH')
  })

  it('meer regionale reeksen: alle winnaars stijgen en evenveel zakken er, naar de kleinste reeks', () => {
    const ids = [101, 201, 301, 401, 501, 601, 701, 801, 901, 1001]
    const v = seizoenSlot([reeks('LH', ids.slice(0, 4)), reeks('RHA', ids.slice(4, 8)), reeks('RHB', ids.slice(8))], ploegen(ids))
    expect(v[0]!.daalt.sort()).toEqual([301, 401])
    expect([naarVan(v, 501), naarVan(v, 901)]).toEqual(['LH', 'LH'])
    // RHB heeft maar twee ploegen: de eerste daler gaat daarheen.
    expect(v[0]!.rijen.map((r) => r.naar)).toContain('RHB')
  })

  it('samen bovenaan: een testwedstrijd beslist, het doelverschil niet', () => {
    const r = reeks('2NAH', [101, 201, 301])
    r.stand[1]!.points = 40
    const open = seizoenSlot([reeks('1NAH', [401, 501]), r], ploegen([101, 201, 301, 401, 501]))
    expect(open[1]!.kampioen).toBeNull()
    expect(open[1]!.testen).toEqual([{ soort: 'kampioen', ploegen: [101, 201] }])
    expect(slotBezwaren(open)).toEqual({ open: 0, testen: 1 })
    const klaar = seizoenSlot([reeks('1NAH', [401, 501]), { ...r, testen: [test(101, 201, 8, 11)] }], ploegen([101, 201, 301, 401, 501]))
    expect(klaar[1]!.kampioen).toBe(201)
    expect(naarVan(klaar, 201)).toBe('1NAH')
  })

  it('samen onderaan: een testwedstrijd wijst de daler aan', () => {
    const r = reeks('1NAH', [101, 201, 301])
    r.stand[1]!.points = r.stand[2]!.points
    const p = ploegen([101, 201, 301, 401, 501])
    const open = seizoenSlot([r, reeks('2NAH', [401, 501])], p)
    expect(open[0]!.testen).toEqual([{ soort: 'daler', ploegen: [201, 301] }])
    expect(open[0]!.daalt).toEqual([])
    const klaar = seizoenSlot([{ ...r, testen: [test(301, 201, 12, 4)] }, reeks('2NAH', [401, 501])], p)
    expect(klaar[0]!.daalt).toEqual([201])
  })

  it('zit de club al in 1ste nationale, dan speelt de volgende een stijgingsduel tegen de daler', () => {
    // Club 1 speelt al in 1NAH (101) en wint ook 2NAH (102).
    const p = ploegen([101, 201, 301, 102, 401, 501])
    const r = reeks('2NAH', [102, 401, 501])
    const open = seizoenSlot([reeks('1NAH', [101, 201, 301]), r], p)
    expect(open[1]!.testen).toEqual([{ soort: 'stijgingsduel', ploegen: [401, 301] }])
    expect(naarVan(open, 102)).toBe('2NAH')
    const wint = seizoenSlot([reeks('1NAH', [101, 201, 301]), { ...r, testen: [test(401, 301, 9, 3)] }], p)
    expect([naarVan(wint, 401), naarVan(wint, 301)]).toEqual(['1NAH', '2NAH'])
    const verliest = seizoenSlot([reeks('1NAH', [101, 201, 301]), { ...r, testen: [test(401, 301, 3, 9)] }], p)
    expect([naarVan(verliest, 401), naarVan(verliest, 301)]).toEqual(['2NAH', '1NAH'])
  })

  it('in 2de nationale heren mag een club twee ploegen hebben', () => {
    const p = ploegen([101, 201, 301, 102, 401])
    const v = seizoenSlot([reeks('2NAH', [101, 201, 301]), reeks('LH', [102, 401])], p)
    expect(naarVan(v, 102)).toBe('2NAH')
  })

  it('beloften volgen de eerste ploeg; jeugd heeft enkel een kampioen', () => {
    const p = ploegen([101, 201, 301, 401, 102, 302, 501, 601, 701])
    const v = seizoenSlot([reeks('1NAH', [101, 301]), reeks('2NAH', [201, 401]), reeks('1NAHB', [102, 302]), reeks('U16J', [501, 601, 701])], p)
    expect(naarVan(v, 302)).toBe('2NAHB')
    expect(naarVan(v, 102)).toBe('1NAHB')
    expect(v.find((r) => r.reeks === 'U16J')).toMatchObject({ kampioen: 501, stijgt: [], daalt: [] })
  })

  it('weigeren en eigen keuzes gaan voor', () => {
    const p = ploegen([101, 201, 301, 401])
    const r = [reeks('1NAH', [101, 201]), reeks('2NAH', [301, 401])]
    expect(naarVan(seizoenSlot(r, p, { weigert: [301] }), 301)).toBe('2NAH')
    expect(naarVan(seizoenSlot(r, p, { naar: { '201': '1NAH' } }), 201)).toBe('1NAH')
    expect(seizoenSlot(r, p, { kampioen: { '2NAH': 401 } })[1]!.stijgt).toEqual([401])
  })
})

describe('metTest', () => {
  it('bij drie ploegen moet iedereen tegen iedereen gespeeld hebben', () => {
    expect(metTest([1, 2, 3], [test(1, 2, 5, 3)], 1)).toBeNull()
    expect(metTest([1, 2, 3], [test(1, 2, 5, 3), test(2, 3, 9, 1), test(3, 1, 4, 6)], 1)).toEqual([1, 2, 3])
    expect(metTest([1, 2], [test(1, 2, 5, 5)], 1)).toBeNull()
  })
})

describe('reeksen', () => {
  it('kent hoger en lager, en houdt heren en dames uit elkaar', () => {
    expect(isHoger('1NAH', 'LH')).toBe(true)
    expect(isHoger('RHA', 'LH')).toBe(false)
    expect(mogelijkeReeksen('LD')).toEqual(['1NAD', 'LD', 'RDA', 'RDB'])
    expect(mogelijkeReeksen('U14J')).toEqual(['U14J'])
    expect(mogelijkeReeksen('2NAH')).not.toContain('2NAHB')
    expect(mogelijkeReeksen('1NAHB')).toEqual(['1NAHB', '2NAHB', 'RHA', 'RHB', 'RHC'])
  })
})
