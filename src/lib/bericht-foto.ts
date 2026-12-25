import fs from 'fs/promises'
import path from 'path'

import sharp from 'sharp'

// Foto's in berichten. Altijd opnieuw opgeslagen als webp van hoogstens 1600 px: dat is snel op een gsm en laat de
// verborgen gegevens (waar en wanneer de foto genomen is) weg. Ze staan in een eigen map zonder publieke URL;
// /api/berichten/foto geeft ze enkel aan wie bij het gesprek hoort.

const NAAM = /^[0-9a-f-]{36}\.webp$/
export const MAX_FOTO_BYTES = 12 * 1024 * 1024
// Pas bij gebruik laden: collections/Media.ts en de berichten-collectie verwijzen anders in een kring naar elkaar.
const pad = async (naam: string) => path.join((await import('../collections/Media')).uploadDirFor('berichten'), naam)

/** Geeft de bestandsnaam, of null als dit geen foto is. */
export async function fotoBewaren(bron: ArrayBuffer): Promise<string | null> {
  let beeld: Buffer
  try {
    beeld = await sharp(Buffer.from(bron), { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer()
  } catch {
    return null
  }
  const naam = `${crypto.randomUUID()}.webp`
  await fs.writeFile(await pad(naam), beeld)
  return naam
}

export const fotoLezen = async (naam: unknown): Promise<Buffer | null> => (typeof naam === 'string' && NAAM.test(naam) ? fs.readFile(await pad(naam)).catch(() => null) : null)
export async function fotoWissen(naam: unknown): Promise<void> {
  if (typeof naam === 'string' && NAAM.test(naam)) await fs.unlink(await pad(naam)).catch(() => {})
}
