import { describe, expect, it } from 'vitest'

import { isPlatformOpen, meldPlatformOpen } from '@/lib/platform-open'

describe('Mijn Krachtbal open', () => {
  it('blijft open tot het laatste kader weg is', () => {
    expect(isPlatformOpen()).toBe(false)
    const a = meldPlatformOpen()
    const b = meldPlatformOpen()
    a()
    expect(isPlatformOpen()).toBe(true)
    b()
    expect(isPlatformOpen()).toBe(false)
  })
})
