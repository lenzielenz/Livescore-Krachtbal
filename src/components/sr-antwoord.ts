'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState, useTransition } from 'react'

import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'

/** Wat op de knop van een dag staat: hoeveel wedstrijden je in één keer bevestigt, of welk uur nog open staat. */
export function bevestigTekst(open: number, opDieDag: number, uur: string): string {
  if (open > 1) return open === opDieDag ? `Bevestig alle ${open}` : `Bevestig ${open} wedstrijden`
  return opDieDag > 1 ? `Bevestig ${uur}` : 'Bevestig'
}

/**
 * Eén antwoord van de scheidsrechter voor meer wedstrijden: ik fluit ze, of ik kan niet. Loopt er één mis, dan zegt het
 * scherm daarna wat nog open staat.
 */
export function useSrAntwoord(): [boolean, (wedstrijden: number[], action: 'akkoord' | 'release') => Promise<boolean>] {
  const router = useRouter()
  const [stuurt, setStuurt] = useState(false)
  const [ververst, start] = useTransition()
  const antwoord = useCallback(
    async (wedstrijden: number[], action: 'akkoord' | 'release') => {
      setStuurt(true)
      try {
        for (const id of wedstrijden) await post(`/api/scheidsrechter/wedstrijd/${id}`, { action })
        toast('success', action === 'release' ? 'Doorgegeven' : wedstrijden.length > 1 ? `${wedstrijden.length} wedstrijden bevestigd` : 'Bevestigd')
        return true
      } catch (err) {
        toast('error', (err as Error).message)
        return false
      } finally {
        setStuurt(false)
        start(() => router.refresh())
      }
    },
    [router],
  )
  return [stuurt || ververst, antwoord]
}
