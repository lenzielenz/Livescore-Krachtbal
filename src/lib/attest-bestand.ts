import sharp from 'sharp'

// Wat iemand oplaadt als medisch attest, klaarmaken om te lezen en te bewaren. Een gsm of scanner levert van alles:
// een iPhone-foto (HEIC), een foto van 48 megapixel, een bestand zonder type of met het verkeerde. Niemand hoeft dat te
// weten of te herstellen: we kijken naar de inhoud zelf en maken er een gewone JPG, PNG, WebP of PDF van.

/** Een stapel in één PDF mag groot zijn; een los attest is na het klaarmaken een paar MB. */
export const UPLOAD_MAX_BYTES = 60 * 1024 * 1024
/** Groter dan dit bewaren we een foto niet: alles staat er dan nog haarscherp op. */
const FOTO_MAX_BYTES = 5 * 1024 * 1024
const FOTO_MAAT = 3600

type Soort = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' | 'heic' | 'beeld'

/** Wat is dit echt? Uit de eerste bytes, niet uit de naam of het type dat de browser meegeeft. */
export function soortVan(b: Uint8Array): Soort | null {
  const tekst = (van: number, tot: number) => String.fromCharCode(...b.subarray(van, tot))
  if (tekst(0, 1024).includes('%PDF-')) return 'application/pdf'
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'
  if (b[0] === 0x89 && tekst(1, 4) === 'PNG') return 'image/png'
  if (tekst(0, 4) === 'RIFF' && tekst(8, 12) === 'WEBP') return 'image/webp'
  if (tekst(4, 8) === 'ftyp') return /^(hei[cxms]|hev[cxms]|mif1|msf1)/.test(tekst(8, 12)) ? 'heic' : 'beeld'
  if (tekst(0, 3) === 'GIF' || tekst(0, 2) === 'II' || tekst(0, 2) === 'MM') return 'beeld'
  return null
}

export type Klaar = { ok: true; bestand: File } | { ok: false; fout: string }

export async function attestKlaarmaken(invoer: unknown): Promise<Klaar> {
  if (!(invoer instanceof File) || !invoer.size) return { ok: false, fout: 'Kies een foto of een scan.' }
  if (invoer.size > UPLOAD_MAX_BYTES) return { ok: false, fout: 'Dit bestand is groter dan 60 MB. Splits de scan in twee.' }
  const data = Buffer.from(await invoer.arrayBuffer())
  const soort = soortVan(data)
  const naam = invoer.name || 'attest'
  if (!soort) return { ok: false, fout: 'Dit is geen foto of PDF. Neem een foto van het blad.' }
  if (soort === 'application/pdf') return { ok: true, bestand: invoer.type === soort ? invoer : new File([new Uint8Array(data)], naam, { type: soort }) }
  try {
    if (soort === 'heic') {
      const { default: decode } = await import('heic-decode')
      const { width, height, data: rgba } = await decode({ buffer: data })
      return { ok: true, bestand: await alsJpg(sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), { raw: { width, height, channels: 4 } }), naam) }
    }
    if (soort === 'beeld' || data.length > FOTO_MAX_BYTES) return { ok: true, bestand: await alsJpg(sharp(data, { limitInputPixels: 200_000_000, failOn: 'none' }).rotate(), naam) }
    return { ok: true, bestand: invoer.type === soort ? invoer : new File([new Uint8Array(data)], naam, { type: soort }) }
  } catch {
    return { ok: false, fout: 'Deze foto is beschadigd. Neem een nieuwe.' }
  }
}

async function alsJpg(p: sharp.Sharp, naam: string): Promise<File> {
  const jpg = await p.flatten({ background: '#fff' }).resize({ width: FOTO_MAAT, height: FOTO_MAAT, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer()
  return new File([new Uint8Array(jpg)], `${naam.replace(/\.[a-z0-9]+$/i, '')}.jpg`, { type: 'image/jpeg' })
}
