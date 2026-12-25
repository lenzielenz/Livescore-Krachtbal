// @vitest-environment node

import { getPayload } from 'payload'
import { describe, expect, it } from 'vitest'

import config from '@/payload.config'

// Vergeet een collectie een schrijfrecht, dan valt Payload terug op "elke ingelogde gebruiker mag dit". Zo kon elke
// supporter lange tijd clublogo's wissen via /api/media. Deze test kijkt bij elke collectie na wat een gewone
// supporter mag: niets, tenzij het hier staat met de reden.
const MAG: Record<string, string[]> = {}

describe('schrijfrechten', () => {
  it('een gewone supporter schrijft nergens rechtstreeks', async () => {
    const payload = await getPayload({ config: await config })
    const user = { id: 999_999, collection: 'users', roles: ['viewer'], email: 'fan@x.be' }
    const fout: string[] = []
    for (const { config: c } of Object.values(payload.collections)) {
      if (c.slug.startsWith('payload-')) continue
      for (const actie of ['create', 'update', 'delete'] as const) {
        const r = await (c.access[actie] as (a: unknown) => unknown)({ req: { user, payload }, id: 1, data: {} })
        // `true` = alles; een voorwaarde (Where) beperkt tot eigen gegevens.
        if (r === true && !MAG[c.slug]?.includes(actie)) fout.push(`${c.slug}.${actie}`)
      }
    }
    expect(fout).toEqual([])
  })
})
