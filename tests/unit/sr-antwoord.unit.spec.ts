// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { bevestigTekst } from '@/components/sr-antwoord'

describe('de knop om een dag te bevestigen', () => {
  it('zegt precies wat je bevestigt', () => {
    expect(bevestigTekst(1, 1, '20:00')).toBe('Bevestig')
    expect(bevestigTekst(1, 2, '20:00')).toBe('Bevestig 20:00')
    expect(bevestigTekst(3, 3, '09:00')).toBe('Bevestig alle 3')
    expect(bevestigTekst(2, 3, '09:00')).toBe('Bevestig 2 wedstrijden')
  })
})
