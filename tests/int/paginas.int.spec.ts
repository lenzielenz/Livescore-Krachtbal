// @vitest-environment node

import type { Payload } from 'payload'
import { getPayload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { STANDAARD } from '@/lib/paginas'
import { laadPaginas, paginaDoen } from '@/lib/paginas-server'
import config from '@/payload.config'

let payload: Payload
const slugs = async (alles = false) => (await laadPaginas(payload, alles)).map((p) => p.slug)

describe("infopagina's", () => {
  beforeAll(async () => {
    payload = await getPayload({ config })
    await payload.delete({ collection: 'paginas', where: { id: { exists: true } }, overrideAccess: true })
  })

  it('toont de standaard zonder iets in de databank', async () => {
    expect(await slugs()).toEqual(STANDAARD.map((s) => s.slug))
  })

  it('aanpassen, verbergen en terugzetten van een standaardpagina', async () => {
    const b = { actie: 'bewaar', slug: 'tarieven', titel: 'Prijzen', kort: '', icoon: 'euro', tekst: 'Alles gratis', zichtbaar: true }
    expect(await paginaDoen(payload, b)).toEqual({ ok: true })
    expect((await laadPaginas(payload)).find((p) => p.slug === 'tarieven')).toMatchObject({ titel: 'Prijzen', tekst: 'Alles gratis', aangepast: true })
    await paginaDoen(payload, { ...b, zichtbaar: false })
    expect(await slugs()).not.toContain('tarieven')
    expect(await slugs(true)).toContain('tarieven')
    expect((await payload.count({ collection: 'paginas', overrideAccess: true })).totalDocs).toBe(1)
    await paginaDoen(payload, { actie: 'weg', slug: 'tarieven' })
    expect((await laadPaginas(payload)).find((p) => p.slug === 'tarieven')).toMatchObject({ titel: 'Tarieven', aangepast: false })
  })

  it('een eigen pagina krijgt een adres van haar titel, nooit twee keer hetzelfde', async () => {
    const b = { actie: 'bewaar', titel: 'Voor ouders', tekst: 'Welkom' }
    expect(await paginaDoen(payload, b)).toEqual({ ok: true })
    expect(await slugs()).toContain('voor-ouders')
    expect(await paginaDoen(payload, b)).toMatchObject({ ok: false, status: 409 })
    expect(await paginaDoen(payload, { ...b, titel: 'Tarieven' })).toMatchObject({ ok: false, status: 409 })
    expect(await paginaDoen(payload, { ...b, titel: 'Leeg', tekst: ' ' })).toMatchObject({ ok: false, status: 400 })
  })

  it('een bezoeker schrijft niet en ziet geen verborgen pagina', async () => {
    await payload.create({ collection: 'paginas', data: { slug: 'geheim', titel: 'G', tekst: 'x', zichtbaar: false }, overrideAccess: true })
    const res = await payload.find({ collection: 'paginas', overrideAccess: false, limit: 100 })
    expect(res.docs.map((d) => d.slug)).not.toContain('geheim')
    await expect(payload.create({ collection: 'paginas', data: { slug: 'x', titel: 'x', tekst: 'x' }, overrideAccess: false })).rejects.toThrow()
  })
})
