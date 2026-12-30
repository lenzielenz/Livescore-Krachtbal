'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { SrWaar, type WaarClub } from '@/components/SrWaar'
import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'
import type { SrProfiel } from '@/lib/scheidsrechter-planning'

type Mijn = Pick<SrProfiel, 'vervoer' | 'plaats' | 'lat' | 'lng' | 'beperkt' | 'terreinen' | 'maxKm' | 'maxPerDag'>

/** Hoe kom ik, van waar, en waar wil ik fluiten? Wie verdeelt, ziet hetzelfde en het voorstel houdt er rekening mee. */
export function MijnProfiel({ begin, clubs }: { begin: Mijn; clubs: WaarClub[] }) {
  const router = useRouter()
  const [f, setF] = useState(begin)
  const [bezig, setBezig] = useState(false)
  const [anders, setAnders] = useState(false)
  const bewaar = async () => {
    setBezig(true)
    try {
      const d = await post<{ profiel: SrProfiel }>('/api/scheidsrechter/profiel', { profiel: f })
      const { vervoer, plaats, lat, lng, beperkt, terreinen, maxKm, maxPerDag } = d.profiel
      setF({ vervoer, plaats, lat, lng, beperkt, terreinen, maxKm, maxPerDag })
      setAnders(false)
      toast('success', 'Bewaard. Wie verdeelt, ziet het meteen.')
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  return (
    <form
      className="mp"
      onSubmit={(e) => {
        e.preventDefault()
        void bewaar()
      }}
    >
      <SrWaar
        f={f}
        zet={(d) => {
          setF((s) => ({ ...s, ...d }))
          setAnders(true)
        }}
        clubs={clubs}
        zoekUrl="/api/scheidsrechter/profiel"
      />
      <button type="submit" className="fl-ja mp-bewaar" disabled={bezig || !anders}>
        {bezig ? 'Bewaren…' : anders ? 'Bewaren' : 'Bewaard'}
      </button>
    </form>
  )
}
