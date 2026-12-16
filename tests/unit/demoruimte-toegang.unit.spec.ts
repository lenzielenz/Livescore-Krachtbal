import { afterEach, describe, expect, it, vi } from 'vitest'

import { beheerCodeKlopt, beheercodeUitVerzoek, beheerNodig, codeHash, demoToegang } from '@/lib/demoruimte/toegang'

// Proefomgeving: met DEMO_BEHEERCODE wist enkel wie die tweede code kent de demowereld (opnieuw
// klaarzetten, referendum resetten). Zonder die variabele blijft alles zoals voor een presentatie.

afterEach(() => vi.unstubAllEnvs())

const verzoek = (body: unknown) => new Request('http://x/api/demoruimte/klaarzetten', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })

describe('beheercode van de proefomgeving', () => {
  it('zonder DEMO_BEHEERCODE mag wissen zoals vroeger (presentatie)', () => {
    vi.stubEnv('DEMO_BEHEERCODE', '')
    expect(beheerNodig()).toBe(false)
    expect(beheerCodeKlopt(null)).toBe(true)
    expect(beheerCodeKlopt(undefined)).toBe(true)
  })

  it('met DEMO_BEHEERCODE enkel met de juiste code', () => {
    vi.stubEnv('DEMO_BEHEERCODE', 'enkel-voor-de-beheerder')
    expect(beheerNodig()).toBe(true)
    expect(beheerCodeKlopt('enkel-voor-de-beheerder')).toBe(true)
    expect(beheerCodeKlopt('  enkel-voor-de-beheerder ')).toBe(true)
    expect(beheerCodeKlopt('fout')).toBe(false)
    expect(beheerCodeKlopt('')).toBe(false)
    expect(beheerCodeKlopt(null)).toBe(false)
    expect(beheerCodeKlopt(42)).toBe(false)
  })

  it('de toegangscode is niet de beheercode', () => {
    vi.stubEnv('PLATFORM_OMGEVING', 'demo')
    vi.stubEnv('DEMO_TOEGANGSCODE', 'voor-iedereen')
    vi.stubEnv('DEMO_BEHEERCODE', 'enkel-voor-de-beheerder')
    expect(demoToegang(codeHash('voor-iedereen'))).toBe(true)
    expect(beheerCodeKlopt('voor-iedereen')).toBe(false)
  })

  it('leest de code uit de JSON-body, ook als die leeg of kapot is', async () => {
    expect(await beheercodeUitVerzoek(verzoek({ beheercode: 'abc' }))).toBe('abc')
    expect(await beheercodeUitVerzoek(verzoek({}))).toBeNull()
    expect(await beheercodeUitVerzoek(verzoek({ beheercode: 5 }))).toBeNull()
    expect(await beheercodeUitVerzoek(verzoek('geen json'))).toBeNull()
    expect(await beheercodeUitVerzoek(new Request('http://x', { method: 'POST' }))).toBeNull()
  })
})
