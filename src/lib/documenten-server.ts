import type { Payload, Where } from 'payload'

import { withDbLock } from './db-lock'
import { documentBestandBewaren, documentBestandLezen, haalVanBron } from './document-bestand'
import { BRON, BRON_ORG, BRON_PAGINAS, bronSeizoenen, DOC_SOORTEN, type DocSoort, type Ext, extVan, type Gevonden, isZicht, type Kijker, leesBron, magBeheren, magZien, MAX_DOC_BYTES, type Zicht, zichtKeuzes } from './documenten'
import { haalFederatiePagina } from './federatie-fetch'
import { withLock } from './async-mutex'
import { relId } from './meldingen'
import { laadOrganen } from './organen-server'
import { seasonFromDate } from './seasons'
import { isDag } from './sr-beschikbaarheid'
import type { Uitkomst } from './wie-komt'

// Documenten, de serverkant. Een verslag dat op het platform zelf geschreven werd (lib/vergaderingen-server.ts)
// staat mee in de lijst; zijn PDF wordt telkens uit het verslag gemaakt en dus nergens dubbel bewaard.

export type DocRij = {
  /** `d12` = document, `v7` = verslag van een vergadering. */
  id: string
  titel: string
  soort: DocSoort
  ext: Ext
  orgaan: string | null
  clubId: number | null
  club: string | null
  datum: string | null
  seizoen: string | null
  zicht: Zicht
  mag: boolean
  /** Overgenomen van krachtbal.be: verbergen kan, verwijderen niet (het zou terugkomen). */
  bron: boolean
  url: string
}

const clubVan = (v: unknown) => ({ clubId: relId(v), club: v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : null })
const seizoenVan = (dag: string | null | undefined) => (dag ? seasonFromDate(new Date(`${dag.slice(0, 10)}T12:00:00Z`)) : null)

/** Enkel wat deze kijker mag zien, vooraf gefilterd in de databank en daarna nog eens per rij. */
function waar(k: Kijker): Where {
  const clubs = [...new Set([...(k.club != null ? [k.club] : []), ...k.leden])]
  const of: Where[] = [{ zicht: { equals: 'iedereen' } }]
  if (k.fed) of.push({ club: { exists: false } })
  if (k.organen.length) of.push({ orgaan: { in: k.organen } })
  if (k.club != null) of.push({ zicht: { equals: 'clubs' } })
  if (clubs.length) of.push({ club: { in: clubs } })
  return { or: of }
}

export async function laadDocumenten(payload: Payload, k: Kijker): Promise<DocRij[]> {
  const [docs, verg] = await Promise.all([
    payload.find({ collection: 'documenten', where: waar(k), sort: '-datum', depth: 1, limit: 2000, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'vergaderingen', where: { and: [{ status: { equals: 'klaar' } }, waar(k)] }, sort: '-datum', depth: 1, limit: 1000, pagination: false, select: { titel: true, orgaan: true, club: true, datum: true, zicht: true }, overrideAccess: true }),
  ])
  const uit: DocRij[] = []
  for (const d of docs.docs) {
    const { clubId, club } = clubVan(d.club)
    const e = { club: clubId, orgaan: d.orgaan ?? null }
    if (!magZien(k, e, d.zicht)) continue
    uit.push({ id: `d${d.id}`, titel: d.titel, soort: d.soort, ext: (extVan(`x.${d.ext}`) ?? 'pdf') as Ext, orgaan: e.orgaan, clubId, club, datum: d.datum ?? null, seizoen: d.seizoen ?? seizoenVan(d.datum), zicht: d.zicht, mag: magBeheren(k, e), bron: Boolean(d.bron), url: `/api/documenten/${d.id}` })
  }
  for (const v of verg.docs) {
    const { clubId, club } = clubVan(v.club)
    const e = { club: clubId, orgaan: v.orgaan ?? null }
    if (!magZien(k, e, v.zicht)) continue
    const dag = String(v.datum).slice(0, 10)
    uit.push({ id: `v${v.id}`, titel: v.titel, soort: 'verslag', ext: 'pdf', orgaan: e.orgaan, clubId, club, datum: dag, seizoen: seizoenVan(dag), zicht: v.zicht, mag: false, bron: false, url: `/api/vergaderingen/pdf?id=${v.id}` })
  }
  return uit.sort((a, b) => (b.datum ?? '').localeCompare(a.datum ?? '') || a.titel.localeCompare(b.titel, 'nl', { numeric: true }))
}

/** Het bestand zelf. `ga` = we hebben het niet en konden het niet ophalen: stuur de lezer naar krachtbal.be. */
export async function openDocument(payload: Payload, k: Kijker, id: number): Promise<{ data: Buffer; ext: Ext; naam: string } | { ga: string } | null> {
  const d = await payload.findByID({ collection: 'documenten', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!d || !magZien(k, { club: relId(d.club), orgaan: d.orgaan ?? null }, d.zicht)) return null
  const ext = extVan(`x.${d.ext}`)
  if (!ext) return null
  const naam = `${[d.titel, d.datum].filter(Boolean).join(' ').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'document'}.${ext}`
  let data = await documentBestandLezen(d.bestand)
  if (!data && d.bron) {
    // Eén keer ophalen, daarna staat het hier: ook als de oude site ooit verdwijnt.
    data = await withLock(`document:${id}`, async () => {
      const nu = await payload.findByID({ collection: 'documenten', id, depth: 0, disableErrors: true, overrideAccess: true })
      const al = await documentBestandLezen(nu?.bestand)
      if (al || !nu) return al
      const vers = await haalVanBron(d.bron!)
      const bestand = vers && (await documentBestandBewaren(ext, vers))
      if (bestand) await payload.update({ collection: 'documenten', id, data: { bestand, grootte: vers.length }, overrideAccess: true })
      return vers
    })
    if (!data) return { ga: d.bron }
  }
  return data ? { data, ext, naam } : null
}

const tekst = (v: unknown, max: number) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)

/** Titel, soort, comité, datum en wie het ziet: gelijk voor een nieuw en een bestaand document. */
async function velden(payload: Payload, k: Kijker, b: Record<string, unknown>) {
  const titel = tekst(b.titel, 140)
  const soort = DOC_SOORTEN.find((s) => s === b.soort)
  const club = b.van === 'club' ? k.club : null
  const orgaan = club == null && b.orgaan ? ((await laadOrganen(payload)).find((o) => o.code === b.orgaan)?.code ?? null) : null
  if (!titel) return { ok: false as const, status: 400, error: 'Geef een titel.' }
  if (!soort || (b.datum && !isDag(b.datum))) return { ok: false as const, status: 400, error: 'Ongeldige aanvraag.' }
  if ((b.van === 'club' && club == null) || !magBeheren(k, { club, orgaan })) return { ok: false as const, status: 403, error: 'Dit mag je niet.' }
  const zicht = isZicht(b.zicht) && zichtKeuzes(club != null).some(([z]) => z === b.zicht) ? b.zicht : 'intern'
  const datum = b.datum ? String(b.datum) : null
  return { ok: true as const, data: { titel, soort, club, orgaan, datum, seizoen: seizoenVan(datum), zicht } }
}

export async function documentOpladen(payload: Payload, user: { id: unknown }, k: Kijker, b: Record<string, unknown>, bestand: File): Promise<Uitkomst> {
  const ext = extVan(bestand.name)
  if (!ext) return { ok: false, status: 400, error: 'Kies een PDF, Word, Excel of foto.' }
  if (bestand.size > MAX_DOC_BYTES) return { ok: false, status: 413, error: 'Dit bestand is te groot (max. 20 MB).' }
  const v = await velden(payload, k, { ...b, titel: tekst(b.titel, 140) || bestand.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ') })
  if (!v.ok) return v
  const naam = await documentBestandBewaren(ext, new Uint8Array(await bestand.arrayBuffer()))
  if (!naam) return { ok: false, status: 400, error: 'Dit bestand is beschadigd.' }
  await payload.create({ collection: 'documenten', data: { ...v.data, ext, bestand: naam, grootte: bestand.size, door: relId(user.id) }, overrideAccess: true })
  return { ok: true }
}

export async function documentDoen(payload: Payload, k: Kijker, b: Record<string, unknown>): Promise<Uitkomst | null> {
  const id = relId(b.id)
  const d = id == null ? null : await payload.findByID({ collection: 'documenten', id, depth: 0, disableErrors: true, overrideAccess: true })
  if (!d || !magBeheren(k, { club: relId(d.club), orgaan: d.orgaan ?? null })) return { ok: false, status: 404, error: 'Dit document bestaat niet meer.' }
  if (b.actie === 'weg') {
    // Overgenomen van krachtbal.be: enkel verbergen, anders komt het bij de volgende keer gewoon terug.
    if (d.bron) await payload.update({ collection: 'documenten', id: d.id, data: { zicht: 'intern' }, overrideAccess: true })
    else await payload.delete({ collection: 'documenten', id: d.id, overrideAccess: true })
    return { ok: true }
  }
  if (b.actie !== 'wijzig') return null
  const v = await velden(payload, k, { ...b, van: d.club != null ? 'club' : 'federatie' })
  if (!v.ok) return v
  await payload.update({ collection: 'documenten', id: d.id, data: { ...v.data, seizoen: v.data.seizoen ?? d.seizoen }, overrideAccess: true })
  return { ok: true }
}

// ── Overnemen van krachtbal.be ──────────────────────────────────────────────

/** De delen om over te nemen: eerst de losse pagina's, dan elk seizoen. Zo ziet de federatie het vooruitgaan. */
export const importDelen = (): string[] => ['algemeen', ...bronSeizoenen(seasonFromDate(new Date()))]

type Haal = (url: string) => Promise<{ html: string; status: number }>

/** Eén deel overnemen. Wat er al is (zelfde adres), blijft zoals de federatie het zette. */
export async function documentenOvernemen(payload: Payload, deel: string, haal: Haal = haalFederatiePagina): Promise<{ nieuw: number; samen: number }> {
  const paginas =
    deel === 'algemeen'
      ? BRON_PAGINAS
      : bronSeizoenen(seasonFromDate(new Date())).includes(deel)
        ? Object.keys(BRON_ORG).map((org) => ({ pad: `verslagen.php?seizoen=${deel}&org=${org}`, soort: 'verslag' as const }))
        : []
  if (!paginas.length) throw new Error('Dit deel bestaat niet.')
  const gevonden: Gevonden[] = []
  let gelukt = 0
  for (const p of paginas) {
    const r = await haal(BRON + p.pad).catch(() => null)
    if (!r || r.status !== 200) continue
    gelukt++
    gevonden.push(...leesBron(r.html, p.pad, p.soort))
  }
  if (!gelukt) throw new Error('krachtbal.be antwoordt niet. Probeer straks opnieuw.')
  return withDbLock(payload, 'documentImport', 1, async () => {
    const ken = gevonden.length ? new Set((await payload.find({ collection: 'documenten', where: { bron: { in: gevonden.map((g) => g.url) } }, select: { bron: true }, depth: 0, limit: gevonden.length, overrideAccess: true })).docs.map((d) => d.bron)) : new Set()
    let nieuw = 0
    for (const g of gevonden) {
      if (ken.has(g.url)) continue
      ken.add(g.url)
      await payload.create({ collection: 'documenten', data: { titel: g.titel, soort: g.soort, orgaan: g.orgaan, datum: g.datum, seizoen: g.seizoen, zicht: 'iedereen', ext: g.ext, bron: g.url }, overrideAccess: true })
      nieuw++
    }
    return { nieuw, samen: gevonden.length }
  })
}

/** Elke nacht: nieuwe verslagen van dit seizoen erbij. Enkel als de federatie ooit iets overnam. */
export async function documentenBijwerken(payload: Payload): Promise<number> {
  const al = await payload.count({ collection: 'documenten', where: { bron: { exists: true } }, overrideAccess: true })
  if (!al.totalDocs) return 0
  let nieuw = 0
  for (const deel of importDelen().slice(0, 2)) nieuw += (await documentenOvernemen(payload, deel).catch(() => ({ nieuw: 0 }))).nieuw
  return nieuw
}
