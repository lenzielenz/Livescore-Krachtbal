import fs from 'fs/promises'
import path from 'path'

import { type Ext, extVan, klopt, MAX_DOC_BYTES } from './documenten'
import { isToegelatenBron } from './federatie-fetch'
import { resolveMediaDir } from './media-dir'

// De bestanden van /documenten: een eigen map zonder publieke URL. De naam op de schijf is willekeurig, zodat
// niemand hem kan raden; /api/documenten/[id] kijkt na wie het document mag openen.

const NAAM = /^[0-9a-f-]{36}\.(pdf|xlsx|docx|jpg|png)$/
const map = () => path.join(resolveMediaDir(), 'documenten')

/** Bewaart een bestand en geeft zijn naam, of null als de inhoud niet klopt met de extensie. */
export async function documentBestandBewaren(ext: Ext, data: Uint8Array): Promise<string | null> {
  if (!data.length || data.length > MAX_DOC_BYTES || !klopt(ext, data)) return null
  const naam = `${crypto.randomUUID()}.${ext}`
  await fs.mkdir(map(), { recursive: true })
  await fs.writeFile(path.join(map(), naam), data)
  return naam
}

export const documentBestandLezen = async (naam: unknown): Promise<Buffer | null> =>
  typeof naam === 'string' && NAAM.test(naam) ? fs.readFile(path.join(map(), naam)).catch(() => null) : null

export async function documentBestandWissen(naam: unknown): Promise<void> {
  if (typeof naam === 'string' && NAAM.test(naam)) await fs.unlink(path.join(map(), naam)).catch(() => {})
}

/** Een document ophalen bij krachtbal.be, en nergens anders. Ook een omleiding mag de site niet verlaten. */
export async function haalVanBron(url: string): Promise<Buffer | null> {
  const ext = extVan(new URL(url).pathname)
  if (!isToegelatenBron(url) || !ext) return null
  try {
    let doel = url
    for (let i = 0; i < 4; i++) {
      const res = await fetch(doel, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(25_000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KrachtbalLive/1.0; +https://krachtbal.be)' } })
      if (res.status >= 300 && res.status < 400) {
        doel = new URL(res.headers.get('location') ?? '', doel).href
        if (!isToegelatenBron(doel)) return null
        continue
      }
      if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_DOC_BYTES) return null
      const data = Buffer.from(await res.arrayBuffer())
      return data.length <= MAX_DOC_BYTES && klopt(ext, data) ? data : null
    }
  } catch {
    // Onbereikbaar of te traag: de lezer krijgt dan de link naar de bron zelf.
  }
  return null
}
