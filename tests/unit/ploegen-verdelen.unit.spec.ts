import { describe, expect, it } from 'vitest'

import { hoortBij, kortNaam, past, vrijNummer, type VPloeg, type VSpeler } from '@/lib/ploegen-verdelen'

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
