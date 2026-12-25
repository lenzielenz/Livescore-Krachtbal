import type { Payload } from 'payload'

import { type Pagina, PAGINA_ICONEN, type PaginaIcoon, slugVan, voegSamen } from './paginas'
import type { Uitkomst } from './wie-komt'

/** Alle infopagina's. `alles`: ook de verborgen (enkel voor de federatie). */
export async function laadPaginas(payload: Payload, alles = false): Promise<Pagina[]> {
  const res = await payload.find({ collection: 'paginas', sort: 'createdAt', limit: 200, pagination: false, depth: 0, overrideAccess: true })
  const lijst = voegSamen(res.docs)
  return alles ? lijst : lijst.filter((p) => p.zichtbaar)
}

const kort = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)

/** Bewaren, of een aangepaste pagina terugzetten (`weg`). De route controleerde al dat dit de federatie is. */
export async function paginaDoen(payload: Payload, b: Record<string, unknown>): Promise<Uitkomst | null> {
  const nieuw = !kort(b.slug, 60)
  const titel = kort(b.titel, 80)
  const slug = nieuw ? slugVan(titel) : slugVan(kort(b.slug, 60))
  if (!slug) return b.actie === 'weg' ? null : { ok: false, status: 400, error: 'Geef een titel.' }
  const bestaat = (await payload.find({ collection: 'paginas', where: { slug: { equals: slug } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]

  if (b.actie === 'weg') {
    if (bestaat) await payload.delete({ collection: 'paginas', id: bestaat.id, overrideAccess: true })
    return { ok: true }
  }
  if (b.actie !== 'bewaar') return null

  const tekst = String(b.tekst ?? '').trim()
  if (!titel) return { ok: false, status: 400, error: 'Geef een titel.' }
  if (!tekst) return { ok: false, status: 400, error: 'Schrijf een tekst.' }
  if (tekst.length > 30_000) return { ok: false, status: 400, error: 'Deze tekst is te lang.' }
  if (nieuw && (bestaat || voegSamen([]).some((p) => p.slug === slug))) return { ok: false, status: 409, error: 'Er is al een pagina met deze titel.' }
  const data = {
    slug,
    titel,
    kort: kort(b.kort, 80),
    icoon: PAGINA_ICONEN.includes(b.icoon as PaginaIcoon) ? (b.icoon as PaginaIcoon) : 'info',
    tekst,
    zichtbaar: b.zichtbaar !== false,
  }
  if (bestaat) await payload.update({ collection: 'paginas', id: bestaat.id, data, overrideAccess: true })
  else await payload.create({ collection: 'paginas', data, overrideAccess: true })
  return { ok: true }
}
