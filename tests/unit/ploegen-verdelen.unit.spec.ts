import { describe, expect, it } from 'vitest'

import { hoortBij, kortNaam, opReeks, past, ploegKeuze, ploegLabels, vrijNummer, type VPloeg, type VSpeler } from '@/lib/ploegen-verdelen'

const speler = (x: Partial<VSpeler> = {}): VSpeler => ({ id: 1, naam: 'Jelle Jacobs', nr: 5, ploeg: 1, cat: 'U14', geslacht: 'm', hogerVerbod: false, toon: 'ok', ...x })
const ploeg = (id: number, cat: VPloeg['cat'], voor: VPloeg['voor'] = null): VPloeg => ({ id, naam: `P${id}`, reeks: '', cat, voor, coaches: [], volgende: null, verdeelt: true })

describe('wie past in welke ploeg', () => {
  it('eigen leeftijd en één hoger mag; lager en twee hoger niet', () => {
    expect(past(speler(), ploeg(1, 'U14'))).toEqual({ mag: true, let: null })
    expect(past(speler(), ploeg(1, 'U16')).mag).toBe(true)
    expect(past(speler(), ploeg(1, 'senioren'))).toEqual({ mag: false, let: 'Te jong' })
    expect(past(speler({ cat: 'senioren' }), ploeg(1, 'U14'))).toEqual({ mag: false, let: 'Te oud' })
  })
  it('een doktersverbod houdt iemand in zijn eigen leeftijd', () => {
    expect(past(speler({ hogerVerbod: true }), ploeg(1, 'U16'))).toEqual({ mag: false, let: 'Mag niet hoger spelen' })
    expect(past(speler({ hogerVerbod: true }), ploeg(1, 'U14')).mag).toBe(true)
  })
  it('dames en heren: enkel een opmerking; zonder geboortedatum ook', () => {
    expect(past(speler({ cat: 'senioren' }), ploeg(1, 'senioren', 'v'))).toEqual({ mag: true, let: 'Damesploeg' })
    expect(past(speler({ cat: null }), ploeg(1, 'U14'))).toEqual({ mag: true, let: 'Geboortedatum ontbreekt' })
  })
})

describe('waar hoort iemand die niet meer past', () => {
  const oud = speler({ cat: 'U16', ploeg: 1 })
  it('de ploeg van zijn leeftijd, als dat er één is', () => {
    expect(hoortBij(oud, [ploeg(1, 'U14'), ploeg(2, 'U16'), ploeg(3, 'senioren')])).toBe(2)
  })
  it('heeft de club die niet, dan één hoger', () => {
    expect(hoortBij(oud, [ploeg(1, 'U14'), ploeg(3, 'U18')])).toBe(3)
  })
  it('twee keuzes, geen keuze, of hij past nog: de club beslist zelf', () => {
    expect(hoortBij(oud, [ploeg(1, 'U14'), ploeg(2, 'U16'), ploeg(4, 'U16')])).toBeNull()
    expect(hoortBij(oud, [ploeg(1, 'U14')])).toBeNull()
    expect(hoortBij(speler(), [ploeg(1, 'U14'), ploeg(2, 'U16')])).toBeNull()
  })
  it('kiest de damesploeg voor een vrouw', () => {
    expect(hoortBij(speler({ cat: 'senioren', geslacht: 'v' }), [ploeg(1, 'U14'), ploeg(2, 'senioren', 'm'), ploeg(3, 'senioren', 'v')])).toBe(3)
  })
})

it('rugnummer: het eigen als het vrij is, anders het laagste vrije', () => {
  expect(vrijNummer(7, new Set([1, 2]))).toBe(7)
  expect(vrijNummer(2, new Set([1, 2, 4]))).toBe(3)
  expect(vrijNummer(0, new Set())).toBe(1)
})

it('korte naam voor op een kaartje', () => {
  expect(kortNaam('Jelle Jacobs')).toBe('Jelle J.')
  expect(kortNaam(' Ines  Van den Bossche ')).toBe('Ines B.')
  expect(kortNaam('Pelé')).toBe('Pelé')
})

describe('een nieuwe speler: enkel de ploegen waarin hij kan spelen', () => {
  const club = [ploeg(1, 'U12'), ploeg(2, 'U14', 'm'), ploeg(3, 'U16', 'v'), ploeg(4, 'U18', 'm'), ploeg(5, 'U18', 'v'), ploeg(6, 'senioren', 'm'), ploeg(7, 'senioren', 'v')]
  const ids = (cat: VSpeler['cat'], g: 'm' | 'v' | null) => {
    const k = ploegKeuze(club, cat, g)
    return [k.eerst.map((p) => p.id), k.hoger.map((p) => p.id), k.geen]
  }
  it('zonder leeftijd alles, met M of V enkel die van zijn geslacht', () => {
    expect(ids(null, null)).toEqual([[1, 2, 3, 4, 5, 6, 7], [], false])
    expect(ids(null, 'v')).toEqual([[1, 3, 5, 7], [], false])
  })
  it('zijn eigen leeftijd eerst, één hoger apart, de rest weg', () => {
    expect(ids('U12', 'm')).toEqual([[1], [2], false])
    expect(ids('U14', null)).toEqual([[2], [3], false])
    expect(ids('senioren', 'v')).toEqual([[7], [], false])
  })
  it('geen ploeg van zijn leeftijd: dan één hoger (18 en 19 jaar speelt bij de senioren)', () => {
    expect(ids('U20', 'm')).toEqual([[6], [], false])
    expect(ids('U10', 'v')).toEqual([[1], [], false])
  })
  it('enkel een ploeg van het andere geslacht: die telt dan mee', () => {
    expect(ploegKeuze([ploeg(2, 'U14', 'm'), ploeg(7, 'senioren', 'v')], 'U14', 'v').eerst.map((p) => p.id)).toEqual([2])
  })
  it('niets past: de dichtste ploeg, en het scherm zegt het', () => {
    expect(ids('U6', 'm')).toEqual([[1], [], true])
    expect(ploegKeuze([ploeg(1, 'U12'), ploeg(2, 'U14')], 'senioren', 'm')).toMatchObject({ eerst: [{ id: 2 }], geen: true })
    expect(ploegKeuze([], 'U12', 'm')).toEqual({ eerst: [], hoger: [], geen: false })
  })
  it('twee ploegen in dezelfde reeks zijn uit elkaar te houden; van jong naar oud', () => {
    expect(ploegLabels([{ naam: 'KBC A', reeks: 'U18J' }, { naam: 'KBC B', reeks: 'U18J' }, { naam: 'KBC', reeks: 'U12' }, { naam: 'Zomerploeg', reeks: null }])).toEqual(['U18 Jongens · ploeg A', 'U18 Jongens · ploeg B', 'U12', 'Zomerploeg'])
    const t = (naam: string, reeks: string, cat: VPloeg['cat']) => ({ naam, reeks, cat })
    expect(opReeks([t('x', '2NAH', 'senioren'), t('x', '1NAH', 'senioren'), t('b', 'U12', 'U12'), t('a', 'U12', 'U12')]).map((x) => x.naam + x.reeks)).toEqual(['aU12', 'bU12', 'x1NAH', 'x2NAH'])
  })
})
