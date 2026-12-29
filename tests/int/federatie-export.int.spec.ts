// @vitest-environment node

import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { POST } from '@/app/api/federatie/export/route'
import { EXPORT, naarCsv } from '@/lib/federatie-export'
import { unzip } from '@/lib/xlsx-read'

// Alles downloaden: enkel voor de federatie, zonder wachtwoorden, medische gegevens of privé-analyses.

let payload: Payload
const S = Date.now()
const tok: Record<string, string> = {}

const haal = (n?: string) => POST(new Request('http://localhost/api/federatie/export', { method: 'POST', headers: n ? { Authorization: `JWT ${tok[n]}` } : {} }))

describe('alles downloaden', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.create({ collection: 'users', data: { email: `ex-eerste-${S}@test.be`, password: 'export-12345' }, overrideAccess: true })
    const club = Number((await payload.create({ collection: 'clubs', data: { name: `EX club ${S}` } as never, overrideAccess: true })).id)
    const team = Number((await payload.create({ collection: 'teams', data: { name: `EX ploeg ${S}`, club, reeks: 'LH', category: 'senioren' } as never, overrideAccess: true })).id)
    await payload.create({ collection: 'players', data: { team, shirtNumber: 1, name: `=Formule ${S}`, medischeKeuringOp: '2026-08-01', birthDate: '2001-01-01' } as never, overrideAccess: true })
    const eigen = Number((await payload.create({ collection: 'teams', data: { name: `Privé ploeg ${S}`, club, category: 'senioren', analyseOnly: true } as never, overrideAccess: true })).id)
    await payload.create({ collection: 'players', data: { team: eigen, shirtNumber: 2, name: `Privé ${S}`, analyseOnly: true } as never, overrideAccess: true })
    for (const [n, roles] of [['fed', ['federatie']], ['club', ['club-beheerder']]] as const) {
      await payload.create({ collection: 'users', data: { email: `ex-${n}-${S}@test.be`, password: 'export-12345', roles, club } as never, overrideAccess: true })
      tok[n] = String((await payload.login({ collection: 'users', data: { email: `ex-${n}-${S}@test.be`, password: 'export-12345' } })).token)
    }
  }, 120_000)

  it('is enkel voor de federatie', async () => {
    expect((await haal()).status).toBe(401)
    expect((await haal('club')).status).toBe(403)
  })

  it('geeft een zip met één bestand per soort, zonder geheimen, medische velden of privé-analyses', async () => {
    const r = await haal('fed')
    expect([r.status, r.headers.get('Content-Type')]).toEqual([200, 'application/zip'])
    const z = unzip(Buffer.from(await r.arrayBuffer()))
    expect([...z.keys()].sort()).toEqual(EXPORT.map((e) => `${e.naam}.csv`).sort())
    const leden = z.get('leden.csv')!.toString('utf8')
    expect(leden).toContain(`'=Formule ${S}`)
    expect(leden).not.toContain(`Privé ${S}`)
    expect(z.get('ploegen.csv')!.toString('utf8')).not.toContain(`Privé ploeg ${S}`)
    for (const [naam, data] of z) expect(data.toString('utf8').split('\r\n')[0], naam).not.toMatch(/medisch|hash|salt|token|vrijgaveCode|analyse|sessions/i)
    expect(z.get('accounts.csv')!.toString('utf8')).toContain(`ex-fed-${S}@test.be`)
  })

  it('schrijft een CSV die Excel juist leest', () => {
    expect(naarCsv([{ id: 1, a: 'x;y', b: -5, c: '-cmd', d: null, hash: 'geheim' }])).toBe('\uFEFFid;a;b;c;d\r\n1;"x;y";-5;\'-cmd;')
  })
})
