import { describe, expect, it } from 'vitest'

import { bladen, haltes, lopendeStand, race } from '@/lib/tijdreis'

const K = [
  { seizoen: '1965-1966', reeksen: [{ reeksNaam: 'Eerste afdeling', kampioen: 'Sporta Beernem' }, { reeksNaam: 'Jeugdreeks A', kampioen: 'St. Michiels' }] },
  { seizoen: '1966-1967', reeksen: [{ reeksNaam: 'Eerste afdeling', kampioen: 'St. Michiels' }] },
  { seizoen: '1967-1968', reeksen: [{ reeksNaam: 'Eerste afdeling', kampioen: 'KBC St. Michiels' }, { reeksNaam: 'U12', kampioen: 'Robland St. Michiels' }] },
  { seizoen: '1969-1970', reeksen: [{ reeksNaam: 'Competitie stopgezet COVID 19', kampioen: 'Geen kampioenen' }] },
  { seizoen: '1970-1971', reeksen: [{ reeksNaam: 'Eerste afdeling', kampioen: 'Sporta Beernem' }] },
]
const B = [{ seizoen: '1966-1967', winnaars: [{ categorie: 'Heren', ploeg: 'Sporta Beernem' }, { categorie: 'Dames', ploeg: '?' }] }]
const S = [{ prijs: 'Speler van het jaar', winnaars: [{ jaar: '1968', naam: 'Jan Peeters', club: 'KBC St. Michiels' }, { jaar: '1969', naam: '?', club: 'KBC St. Michiels' }] }]

describe('tijdreis', () => {
  it('één blad per jaar, van het eerste tot het laatste, stille jaren inbegrepen', () => {
    const b = bladen(K, B, S)
    expect(b.map((x) => x.jaar)).toEqual([1966, 1967, 1968, 1969, 1970, 1971])
    expect(b[1].prijzen.map((p) => p.soort)).toEqual(['titel', 'beker'])
    expect(b[3].prijzen).toEqual([])
    expect(b[4].stil).toMatch(/corona/)
  })
  it('een club krijgt haar vroegere namen mee en begint bij haar eerste prijs', () => {
    const b = bladen(K, B, S, 'KBC St. Michiels')
    expect(b.map((x) => [x.jaar, x.prijzen.length])).toEqual([[1966, 1], [1967, 1], [1968, 3]])
    expect(lopendeStand(b).at(-1)).toEqual({ titel: 4, beker: 0, speler: 1 })
    expect(haltes(b, true)).toEqual([{ jaar: 1966, tekst: 'Eerste titel' }, { jaar: 1968, tekst: 'Topjaar: 3 prijzen' }])
  })
  it('de race toont de stand van dat jaar, niet die van nu', () => {
    const r = race(bladen(K, B, S))
    expect(r[0]).toEqual([{ club: 'KBC Beernem', aantal: 1, erbij: 1 }, { club: 'KBC St. Michiels', aantal: 1, erbij: 1 }])
    expect(r[2][0]).toEqual({ club: 'KBC St. Michiels', aantal: 5, erbij: 3 })
    expect(r[5]).toEqual([{ club: 'KBC St. Michiels', aantal: 5, erbij: 0 }, { club: 'KBC Beernem', aantal: 3, erbij: 1 }])
  })
  it('een club zonder prijzen geeft niets', () => {
    expect(bladen(K, B, S, 'KBC Male')).toEqual([])
    expect(haltes([], true)).toEqual([])
  })
})
