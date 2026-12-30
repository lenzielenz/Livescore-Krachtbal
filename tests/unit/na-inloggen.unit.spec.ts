import { describe, expect, it } from 'vitest'

import { naInloggen } from '@/lib/na-inloggen'

describe('na het inloggen', () => {
  it('naar de wedstrijden', () => {
    expect(naInloggen(null)).toBe('/')
    expect(naInloggen('')).toBe('/')
  })
  it('of naar de pagina van de link waarmee je inlogde', () => {
    expect(naInloggen('/scorekeeper/12')).toBe('/scorekeeper/12')
  })
  it('nooit naar een andere site', () => {
    for (const x of ['//kwaad.be', '/\\kwaad.be', 'https://kwaad.be', 'kwaad']) expect(naInloggen(x)).toBe('/')
  })
})
