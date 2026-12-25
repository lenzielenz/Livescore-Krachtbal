// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'

// Elke collection en global moet leesbaar zijn in de databank, ook die van Payload zelf. Op Postgres ging de
// tabel van de documentsloten stuk zodra er meer dan honderd collections waren: dan opent in /admin niets meer.

let payload: Payload

describe('databank', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  it('leest elke collection en global', async () => {
    const stuk: string[] = []
    for (const c of payload.config.collections) await payload.find({ collection: c.slug, limit: 1, depth: 0, overrideAccess: true }).catch((e: Error) => stuk.push(`${c.slug}: ${e.message.slice(0, 120)}`))
    for (const g of payload.config.globals) await payload.findGlobal({ slug: g.slug, depth: 0, overrideAccess: true }).catch((e: Error) => stuk.push(`${g.slug}: ${e.message.slice(0, 120)}`))
    expect(stuk).toEqual([])
  })

  it('houdt de tabel van de documentsloten onder de honderd kolommen', () => {
    expect(payload.config.collections.filter((c) => c.lockDocuments !== false).length).toBeLessThan(80)
  })
})
