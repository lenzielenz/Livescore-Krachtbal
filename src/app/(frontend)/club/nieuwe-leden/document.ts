import { toast } from '@/components/Toaster'

const url = (id: number) => `/api/medische-kaart/pdf?ids=${id}`

/** Het doktersdocument openen om af te drukken. */
export const print = (id: number) => void window.open(url(id), '_blank', 'noopener')

/** Het doktersdocument doorsturen (WhatsApp, mail…); kan dit toestel geen bestand delen, dan downloaden. */
export async function stuurDoor(id: number, voornaam: string): Promise<void> {
  try {
    const res = await fetch(url(id), { credentials: 'include' })
    if (!res.ok) throw new Error()
    const f = new File([await res.blob()], `Doktersattest ${voornaam.replace(/[^\p{L}\d _-]/gu, '')}.pdf`, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f], title: `Doktersattest ${voornaam}` })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = f.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  } catch (err) {
    if ((err as Error).name !== 'AbortError') toast('error', 'Het document openen lukte niet')
  }
}
