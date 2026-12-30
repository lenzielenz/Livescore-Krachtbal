import { describe, expect, it } from 'vitest'

import { hoogsteRol, rollenZin, rolRang, wisselRol } from '@/lib/account-rollen'

describe('rollen in gewone woorden', () => {
  it('de zin noemt de echte rollen, anders supporter', () => {
    expect(rollenZin(['viewer'])).toBe('Supporter')
    expect(rollenZin(['club-lid', 'scheidsrechter', 'viewer'])).toBe('Scheidsrechter en clublid')
  })
  it('een rol aan- en uitzetten laat niemand zonder rol', () => {
    expect(wisselRol(['viewer'], 'club-lid')).toEqual(['club-lid'])
    expect(wisselRol(['club-lid'], 'club-lid')).toEqual(['viewer'])
  })
  it('de hoogste rol bepaalt de volgorde', () => {
    expect(hoogsteRol(['club-lid', 'federatie'])).toBe('federatie')
    expect(rolRang(['admin'])).toBeLessThan(rolRang(['viewer']))
  })
})
