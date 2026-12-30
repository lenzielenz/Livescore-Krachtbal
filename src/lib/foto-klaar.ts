// Een foto klaarmaken vóór het opladen (in de browser): een iPhone-foto (HEIC) wordt een gewone JPG, een foto van 48
// megapixel wordt handelbaar. Zo gaat het vlot, ook op een traag netwerk. Lukt het niet, dan gaat het origineel: de server
// kan er ook mee overweg (lib/attest-bestand.ts).

const MAAT = 3200

export async function fotoKlaar(f: File): Promise<File> {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return f
  if (f.type === 'image/jpeg' && f.size < 2_500_000) return f
  try {
    const beeld = await createImageBitmap(f, { imageOrientation: 'from-image' })
    const s = Math.min(1, MAAT / Math.max(beeld.width, beeld.height))
    const c = document.createElement('canvas')
    c.width = Math.round(beeld.width * s)
    c.height = Math.round(beeld.height * s)
    const ctx = c.getContext('2d')
    if (!ctx) return f
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(beeld, 0, 0, c.width, c.height)
    beeld.close()
    const blob = await new Promise<Blob | null>((klaar) => c.toBlob(klaar, 'image/jpeg', 0.9))
    return blob ? new File([blob], `${f.name.replace(/\.[a-z0-9]+$/i, '') || 'attest'}.jpg`, { type: 'image/jpeg' }) : f
  } catch {
    return f
  }
}

/** Wat iemand mag kiezen: elke foto (ook HEIC) of een PDF. */
export const ATTEST_ACCEPT = 'image/*,.heic,.heif,application/pdf'
