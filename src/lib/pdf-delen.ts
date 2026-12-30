import { toast } from '@/components/Toaster'

/** Een PDF openen om af te drukken. */
export const drukAf = (url: string) => void window.open(url, '_blank', 'noopener')

/** Een PDF doorsturen (WhatsApp, mail…). Kan dit toestel geen bestand delen, dan wordt het gedownload. */
export async function stuurDoor(url: string, titel: string): Promise<void> {
  try {
    const res = await fetch(url, { credentials: 'include' })
    if (!res.ok) throw new Error()
    const f = new File([await res.blob()], `${titel.replace(/[^\p{L}\d _-]/gu, '')}.pdf`, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f], title: titel })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = f.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  } catch (err) {
    if ((err as Error).name !== 'AbortError') toast('error', 'Het document openen lukte niet')
  }
}

/** Het medisch document van één lid, met zijn eigen QR-code. */
export const documentUrl = (lid: number) => `/api/medische-kaart/pdf?ids=${lid}`
export const documentTitel = (voornaam: string) => `Medisch attest ${voornaam}`
