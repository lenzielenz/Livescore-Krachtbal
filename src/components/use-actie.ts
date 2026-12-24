'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState, useTransition } from 'react'

import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'

/** Eén actie naar een route, daarna het scherm verversen. `bezig` tot het nieuwe scherm er staat. */
export function useActie(url: string): [boolean, (body: object, klaar?: string) => Promise<boolean>] {
  const router = useRouter()
  const [stuurt, setStuurt] = useState(false)
  const [ververst, start] = useTransition()
  const doe = useCallback(
    async (body: object, klaar?: string) => {
      setStuurt(true)
      try {
        await post(url, body)
        if (klaar) toast('success', klaar)
        return true
      } catch (err) {
        toast('error', (err as Error).message)
        return false
      } finally {
        setStuurt(false)
        start(() => router.refresh())
      }
    },
    [router, url],
  )
  return [stuurt || ververst, doe]
}
