import { describe, expect, it } from 'vitest'

import { functieZin, ploegGroepen } from '@/lib/functie-zin'

const ploegen = [
  { id: 1, naam: 'U12', reeks: 'U12' },
  { id: 2, naam: 'U18 Jongens', reeks: 'U18J' },
  { id: 3, naam: 'Regionale Dames B', reeks: 'RDB' },
  { id: 4, naam: 'Landelijke Heren', reeks: 'LH' },
  { id: 5, naam: 'Zomerploeg', reeks: null },
]

describe('wat iemand doet in de club, in gewone woorden', () => {
  it('coach en trainer, met de naam van de ploeg erbij', () => {
    expect(functieZin(['coach'], [2], ploegen)).toEqual({ tekst: 'Coach van U18 Jongens', mist: false })
    expect(functieZin(['trainer', 'coach', 'speler'], [1, 2, 4], ploegen).tekst).toBe('Coach en trainer van U12, U18 Jongens en Landelijke Heren · speler')
    expect(functieZin(['jeugdverantwoordelijke'], [], ploegen)).toEqual({ tekst: 'Jeugdverantwoordelijke', mist: false })
    expect(functieZin([], [2], ploegen).tekst).toBe('')
  })
  it('een coach zonder ploeg valt op', () => {
    expect(functieZin(['coach'], [], ploegen)).toEqual({ tekst: 'Coach', mist: true })
  })
  it('de ploegen staan gegroepeerd', () => {
    expect(ploegGroepen(ploegen).map((g) => [g.titel, g.ploegen.map((p) => p.id)])).toEqual([['Jeugd', [1, 2]], ['Dames', [3]], ['Heren', [4]], ['Andere', [5]]])
  })
})
