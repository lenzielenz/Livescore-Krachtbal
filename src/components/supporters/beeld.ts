import type { Beeld } from '@/lib/supporters'

const MAX_VIDEO_MB = 30

/** Foto's verkleinen vóór het versturen: scheelt data langs het veld en houdt de opslag klein. */
async function verklein(file: File, max = 1280, kwaliteit = 0.82): Promise<Blob> {
  const img = await createImageBitmap(file)
  const schaal = Math.min(1, max / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * schaal))
  canvas.height = Math.max(1, Math.round(img.height * schaal))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('geen canvas')
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((ja, nee) => canvas.toBlob((b) => (b ? ja(b) : nee(new Error('verkleinen'))), 'image/jpeg', kwaliteit))
}

/** Plaatst een foto of video in de tribune. Geeft het beeld terug, of een tekst die zegt wat er misging. */
export async function plaatsBeeld(matchId: number, file: File): Promise<Beeld | string> {
  const video = file.type.startsWith('video/')
  if (video && file.size > MAX_VIDEO_MB * 1024 * 1024) return `Die video is te groot (hoogstens ${MAX_VIDEO_MB} MB).`
  try {
    const fd = new FormData()
    if (video) fd.append('video', file)
    else fd.append('photo', new File([await verklein(file)], 'foto.jpg', { type: 'image/jpeg' }))
    const res = await fetch(`/api/match/${matchId}/instant`, { method: 'POST', body: fd })
    const d = (await res.json().catch(() => ({}))) as { instant?: Beeld; error?: string }
    return res.ok && d.instant ? d.instant : d.error || 'Plaatsen is niet gelukt.'
  } catch {
    return 'Plaatsen is niet gelukt. Probeer het opnieuw.'
  }
}
