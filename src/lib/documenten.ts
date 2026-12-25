// Documenten (/documenten): verslagen, formulieren, reglementen, folders. Puur: geen React, geen databank.
// De serverkant (rechten, bestanden, overnemen van krachtbal.be) staat in documenten-server.ts.

export const DOC_SOORTEN = ['verslag', 'formulier', 'reglement', 'draaiboek', 'folder', 'ander'] as const
export type DocSoort = (typeof DOC_SOORTEN)[number]
export const DOC_NAAM: Record<DocSoort, string> = { verslag: 'Verslagen', formulier: 'Formulieren', reglement: 'Reglement', draaiboek: 'Draaiboek', folder: 'Folders', ander: 'Andere' }

/** Wie het ziet. `clubs` is voor de federatie (elke clubstaf), `leden` voor een club (haar leden). */
export const ZICHT = ['intern', 'clubs', 'leden', 'iedereen'] as const
export type Zicht = (typeof ZICHT)[number]
export const isZicht = (v: unknown): v is Zicht => (ZICHT as readonly unknown[]).includes(v)
export const zichtKeuzes = (vanClub: boolean): [Zicht, string][] =>
  vanClub
    ? [['intern', 'Enkel wij'], ['leden', 'Leden'], ['iedereen', 'Iedereen']]
    : [['intern', 'Enkel wij'], ['clubs', 'Alle clubs'], ['iedereen', 'Iedereen']]

/** Wie vraagt het? `club` = staf van die club, `leden` = clubs waar hij of zijn kind speelt. */
export type Kijker = { ingelogd: boolean; fed: boolean; club: number | null; leden: number[]; organen: string[] }
export const NIEMAND: Kijker = { ingelogd: false, fed: false, club: null, leden: [], organen: [] }
export type Eigenaar = { club: number | null; orgaan: string | null }

/** Beheren: de clubstaf voor haar club; de federatie, en de leden van een comité voor dat comité. */
export const magBeheren = (k: Kijker, e: Eigenaar): boolean => (e.club != null ? k.club === e.club : k.fed || (e.orgaan != null && k.organen.includes(e.orgaan)))

export const magZien = (k: Kijker, e: Eigenaar, z: Zicht): boolean =>
  z === 'iedereen' || magBeheren(k, e) || (e.club != null ? z === 'leden' && k.leden.includes(e.club) : z === 'clubs' && k.club != null)

// ── Bestanden ───────────────────────────────────────────────────────────────

export const MAX_DOC_BYTES = 20 * 1024 * 1024
export type Ext = 'pdf' | 'xlsx' | 'docx' | 'jpg' | 'png'
export const MIME: Record<Ext, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  png: 'image/png',
}
/** Wat een browser zelf veilig toont; de rest wordt gedownload. */
export const TOONT: ReadonlySet<Ext> = new Set<Ext>(['pdf', 'jpg', 'png'])

export function extVan(naam: string): Ext | null {
  const e = /\.([a-z0-9]+)$/i.exec(naam.trim())?.[1]?.toLowerCase()
  return e === 'jpeg' ? 'jpg' : e && e in MIME ? (e as Ext) : null
}

/** Klopt de inhoud met de extensie? Een webpagina met de naam "verslag.pdf" is geen verslag. */
export function klopt(ext: Ext, b: Uint8Array): boolean {
  const begint = (...x: number[]) => x.every((v, i) => b[i] === v)
  if (ext === 'pdf') return Buffer.from(b.subarray(0, 1024)).includes('%PDF-')
  if (ext === 'png') return begint(0x89, 0x50, 0x4e, 0x47)
  if (ext === 'jpg') return begint(0xff, 0xd8, 0xff)
  return begint(0x50, 0x4b, 0x03, 0x04)
}

// ── Overnemen van krachtbal.be ──────────────────────────────────────────────

export type Gevonden = { url: string; ext: Ext; titel: string; soort: DocSoort; orgaan: string | null; datum: string | null; seizoen: string | null }

export const BRON = 'https://www.krachtbal.be/'
/** De nummers van de comités in het adres verslagen.php?org=…, met onze sleutel (lib/organen.ts). */
export const BRON_ORG: Record<string, string> = { '1': 'nsc', '3': 'src-wvl', '4': 'src-ovl', '5': 'limburg' }
export const BRON_VANAF = 2020
export const BRON_PAGINAS: { pad: string; soort: DocSoort }[] = [
  { pad: 'formulieren.php', soort: 'formulier' },
  { pad: 'instap.php', soort: 'folder' },
  { pad: 'spelregels.php', soort: 'reglement' },
  { pad: 'krachtbal2-0.php', soort: 'reglement' },
  { pad: 'draaiboek.php', soort: 'draaiboek' },
]

const ENTITEIT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'", eacute: 'é', euml: 'ë' }
const plat = (h: string) =>
  h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&([a-z0-9#]+);/gi, (m, e: string) => ENTITEIT[e.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim()

/** Een datum uit een bestandsnaam: 26092025 of 20260901. Enkel een dag die bestaat. */
export function datumUitNaam(naam: string): string | null {
  for (const m of naam.matchAll(/(?<!\d)(\d{8})(?!\d)/g)) {
    const c = m[1]!
    for (const [j, mnd, d] of [
      [c.slice(4), c.slice(2, 4), c.slice(0, 2)],
      [c.slice(0, 4), c.slice(4, 6), c.slice(6)],
    ]) {
      const dag = `${j}-${mnd}-${d}`
      const t = new Date(`${dag}T12:00:00Z`)
      if (Number(j) >= 1990 && Number(j) <= 2100 && !Number.isNaN(t.getTime()) && t.toISOString().startsWith(dag)) return dag
    }
  }
  return null
}

/** Een leesbare titel van een bestandsnaam. Een verslag met een datum heet gewoon "Verslag". */
function titelVan(naam: string, datum: string | null): string {
  if (datum) return 'Verslag'
  const t = naam
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_\s]+/g, ' ')
    .replace(/([a-z])(\d{4})\b/gi, '$1 $2')
    .replace(/\b(20\d\d) (20\d\d)\b/, '$1-$2')
    .trim()
  return t === t.toUpperCase() || /^[a-z]/.test(t) ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t
}

const RCVK = /1_RCVK(?:_(\d{4})_(uitleg|met_.*))?\.pdf$/i

/** Alle documenten op één pagina van krachtbal.be, elk één keer. */
export function leesBron(html: string, pagina: string, soort: DocSoort): Gevonden[] {
  const basis = new URL(pagina, BRON)
  const verslagen = basis.pathname.endsWith('verslagen.php')
  const orgaan = verslagen ? (BRON_ORG[basis.searchParams.get('org') ?? ''] ?? null) : null
  const seizoen = verslagen ? basis.searchParams.get('seizoen') : null
  const schoon = html.replace(/<!--[\s\S]*?-->/g, ' ')
  const uit = new Map<string, Gevonden>()
  let kop = ''
  // Koppen en bestanden in volgorde: bij de formulieren staat de naam in de kop boven de link.
  for (const m of schoon.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>|["'(]([^"'()<>]+?\.(?:pdf|xlsx|docx));?["')]([^>]*>([\s\S]{0,300}?)<\/a>)?/gi)) {
    if (m[1] != null) {
      kop = plat(m[1])
      continue
    }
    let u: URL
    let naam: string
    try {
      u = new URL(m[2]!.replace(/&amp;/g, '&'), basis)
      naam = decodeURIComponent(u.pathname.split('/').pop()!)
    } catch {
      continue
    }
    if (!/(^|\.)krachtbal\.be$/i.test(u.hostname) || u.username || u.port) continue
    u.protocol = 'https:'
    u.hostname = 'www.krachtbal.be'
    u.hash = ''
    const ext = extVan(naam)
    if (!ext || uit.has(u.href)) continue
    const link = plat(m[4] ?? '')
    const datum = verslagen ? datumUitNaam(naam) : null
    const r = RCVK.exec(naam)
    const titel = r
      ? r[1]
        ? `RCVK ${r[1]}: ${/^uitleg/i.test(r[2]!) ? 'wat wijzigt' : 'met wijzigingen aangeduid'}`
        : 'RCVK (volledig reglement)'
      : soort === 'formulier' && kop
        ? kop.replace(/\s*\((?:pdf|xlsx)\)\s*$/i, '').replace(/^./, (c) => c.toUpperCase())
        : link && !/klik hier|download|\.(pdf|xlsx|docx)$/i.test(link)
          ? link
          : titelVan(naam, datum)
    uit.set(u.href, { url: u.href, ext, titel, soort: verslagen && !datum ? 'ander' : soort, orgaan, datum, seizoen })
  }
  return [...uit.values()]
}

/** De seizoenen op krachtbal.be, van nu terug tot 2020-2021. */
export function bronSeizoenen(huidig: string): string[] {
  const start = Number(huidig.slice(0, 4))
  return Array.from({ length: Math.max(0, start - BRON_VANAF + 1) }, (_, i) => `${start - i}-${start - i + 1}`)
}
