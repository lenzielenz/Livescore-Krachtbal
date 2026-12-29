import { describe, expect, it } from 'vitest'

import { type AvLid, type AvPunt, besluitZin, type Bus, inDeBus, leesHand, leesPunt, leesStem, opTijdOpgeroepen, quorumVoor, stemmendeLeden, uitslagVan, volmachtFout } from '@/lib/algemene-vergadering'

const punt = (soort: string, extra: Record<string, unknown> = {}): AvPunt => leesPunt({ id: 'p1', t: 'Punt', soort, ...extra })!
const zaal = (stemmen: number, totaal = 12, tweede = false) => ({ stemmen, totaal, tweede })
const K = [{ id: 'a', n: 'An' }, { id: 'b', n: 'Bo' }, { id: 'c', n: 'Cis' }]

describe('algemene vergadering', () => {
  it('beslist met gewone meerderheid; onthoudingen tellen niet, bij gelijk beslist de voorzitter', () => {
    const p = punt('gewoon')
    expect(uitslagVan(p, { voor: 3, tegen: 2, onthouding: 5 }, zaal(10)).aangenomen).toBe(true)
    expect(uitslagVan(p, { voor: 4, tegen: 4 }, zaal(10)).aangenomen).toBeNull()
    expect(uitslagVan({ ...p, voorzitter: 'tegen' }, { voor: 4, tegen: 4 }, zaal(10)).aangenomen).toBe(false)
    expect(uitslagVan({ ...p, voorzitter: 'voor' }, { voor: 3, tegen: 4 }, zaal(10)).aangenomen).toBe(false)
  })
  it('vraagt minstens de helft van de leden, en twee derde voor de statuten', () => {
    expect([5, 6].map((n) => quorumVoor('gewoon', zaal(n)))).toEqual([false, true])
    expect([7, 8].map((n) => quorumVoor('statuten', zaal(n)))).toEqual([false, true])
    expect(quorumVoor('statuten', zaal(2, 12, true))).toBe(true)
    // Een lid uitsluiten blijft twee derde vragen, ook op een tweede vergadering (art. 9 §3).
    expect(quorumVoor('uitsluiting', zaal(2, 12, true))).toBe(false)
    expect(uitslagVan(punt('gewoon'), { voor: 5 }, zaal(5))).toMatchObject({ quorum: false, aangenomen: false })
  })
  it('telt de bijzondere meerderheden', () => {
    expect([5, 6].map((voor) => uitslagVan(punt('statuten'), { voor, tegen: 0, onthouding: 9 - voor }, zaal(9)).aangenomen)).toEqual([false, true])
    expect([7, 8].map((voor) => uitslagVan(punt('doel'), { voor, tegen: 10 - voor }, zaal(10)).aangenomen)).toEqual([false, true])
    expect(uitslagVan(punt('uitsluiting'), { voor: 4, tegen: 2, onthouding: 4 }, zaal(10)).aangenomen).toBe(true)
    expect(uitslagVan(punt('uitsluiting'), { voor: 3, tegen: 2 }, zaal(10)).aangenomen).toBe(false)
  })
  it('neemt een punt buiten de agenda enkel aan als iedereen er is en voor stemt', () => {
    const p = punt('gewoon', { extra: true })
    expect(uitslagVan(p, { voor: 11 }, zaal(11)).aangenomen).toBe(false)
    expect(uitslagVan(p, { voor: 11, tegen: 1 }, zaal(12)).aangenomen).toBe(false)
    expect(uitslagVan(p, { voor: 12 }, zaal(12)).aangenomen).toBe(true)
  })
  it('verkiest wie meer dan de helft haalt, met een herstemming bij gelijk', () => {
    const p = punt('personen', { kandidaten: K, plaatsen: 2 })
    expect(uitslagVan(p, { bulletins: 10, blanco: 2, a: 7, b: 5, c: 4 }, zaal(10))).toMatchObject({ verkozen: ['a', 'b'], herstemming: [] })
    expect(uitslagVan(p, { bulletins: 10, blanco: 0, a: 9, b: 6, c: 6 }, zaal(10))).toMatchObject({ verkozen: ['a'], herstemming: ['b', 'c'] })
    expect(uitslagVan(p, { bulletins: 10, a: 5, tegen: 5 }, zaal(10))).toMatchObject({ verkozen: [], aangenomen: false })
  })
  it('bewaart bij een geheime stemming nooit wie wat koos', () => {
    const p = punt('personen', { kandidaten: K, plaatsen: 2 })
    let b: Bus | null = inDeBus(p, undefined, 'c9', ['a', 'b'])
    b = inDeBus(p, b!, 'c1', ['blanco'])
    expect(b).toEqual({ gestemd: ['c1', 'c9'], telling: { a: 1, b: 1, blanco: 1, bulletins: 2 } })
    expect(inDeBus(p, b!, 'c1', ['a'])).toBeNull()
    expect(inDeBus(punt('gewoon'), undefined, 'c1', ['voor'])?.wie).toEqual({ c1: 'voor' })
  })
  it('leest enkel een geldige stem', () => {
    const p = punt('personen', { kandidaten: K, plaatsen: 2 })
    expect(leesStem(p, ['a', 'a', 'c'])).toEqual(['a', 'c'])
    expect(leesStem(p, ['a', 'b', 'c'])).toBeNull()
    expect(leesStem(p, ['x'])).toBeNull()
    expect(leesStem(p, 'voor')).toBeNull()
    expect(leesStem(punt('gewoon'), 'misschien')).toBeNull()
  })
  it('aanvaardt een telling in de zaal nooit met meer stemmen dan er zijn', () => {
    expect(leesHand(punt('gewoon'), { voor: 6, tegen: 3, onthouding: 1 }, 10)).toEqual({ voor: 6, tegen: 3, onthouding: 1 })
    expect(leesHand(punt('gewoon'), { voor: 8, tegen: 3 }, 10)).toBeNull()
    const p = punt('personen', { kandidaten: K, plaatsen: 2 })
    expect(leesHand(p, { bulletins: 10, blanco: 1, a: 9, b: 4 }, 10)).toMatchObject({ a: 9, b: 4, c: 0 })
    expect(leesHand(p, { bulletins: 10, blanco: 2, a: 9 }, 10)).toBeNull()
  })
  it('telt een volmacht mee, hoogstens één per persoon', () => {
    const l = (k: string): AvLid => ({ k, n: k, club: null, u: null })
    const leden = ['a', 'b', 'c', 'd'].map(l)
    const v = [{ van: 'b', aan: 'a', door: 'x', op: '' }]
    expect(stemmendeLeden(leden, ['a'], v)).toEqual(['a', 'b'])
    expect(stemmendeLeden(leden, ['c'], v)).toEqual(['c'])
    expect(volmachtFout(leden, v, 'c', 'a')).toContain('al een volmacht')
    expect(volmachtFout(leden, v, 'c', 'b')).toContain('gaf zelf')
    expect(volmachtFout(leden, v, 'a', 'c')).toContain('zelf een volmacht')
    expect(volmachtFout(leden, v, 'c', 'd')).toBeNull()
  })
  it('roept minstens vijftien dagen vooraf op, ook over het uurwissel', () => {
    expect(opTijdOpgeroepen('2027-03-20', '2027-04-04')).toBe(true)
    expect(opTijdOpgeroepen('2027-03-21', '2027-04-04')).toBe(false)
  })
  it('zegt het besluit in één zin', () => {
    const p = punt('gewoon')
    const t = { voor: 3, tegen: 1 }
    expect(besluitZin(p, t, uitslagVan(p, t, zaal(6)))).toBe('Aangenomen (3 voor, 1 tegen, 0 onthouding)')
    expect(besluitZin(p, t, uitslagVan(p, t, zaal(4)))).toContain('te weinig leden')
  })
})
