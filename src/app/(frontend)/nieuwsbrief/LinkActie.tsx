'use client'

import { CircleCheck } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'

/** De knop achter een link uit de mail. Pas de klik telt: mailscanners volgen elke link vanzelf. */
export function LinkActie({ t, actie, knop, klaar }: { t: string; actie: 'bevestig' | 'uit'; knop: string; klaar: string }) {
  const [staat, setStaat] = useState<'' | 'bezig' | 'klaar'>('')
  if (staat === 'klaar')
    return (
      <p className="nb-klaar" role="status">
        <CircleCheck size={44} aria-hidden />
        {klaar}
      </p>
    )
  return (
    <button
      type="button"
      className="nb-groot"
      disabled={staat === 'bezig'}
      onClick={async () => {
        setStaat('bezig')
        try {
          await post('/api/nieuwsbrief', { t, actie })
          setStaat('klaar')
        } catch (err) {
          toast('error', (err as Error).message)
          setStaat('')
        }
      }}
    >
      {knop}
    </button>
  )
}
