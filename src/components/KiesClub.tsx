'use client'

import { ChevronDown, Shield } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { toast } from '@/components/Toaster'
import type { ClubKeuze } from '@/lib/club-keuzes'
import { clearNavAuth } from '@/lib/nav-auth-cache'
import { post } from '@/lib/post'
import './kies-club.css'

/** Kies je club en je bent er lid van; de pagina toont meteen wat daarbij hoort. */
export function KiesClub({ clubs }: { clubs: ClubKeuze[] }) {
  const router = useRouter()
  const [club, setClub] = useState('')
  const [bezig, start] = useTransition()
  const kies = (id: string) => {
    if (!id) return
    setClub(id)
    start(async () => {
      try {
        await post('/api/profile/account', { clubId: Number(id) })
        clearNavAuth()
        router.refresh()
      } catch (err) {
        setClub('')
        toast('error', (err as Error).message)
      }
    })
  }
  return (
    <label className="kies-club">
      <Shield size={20} aria-hidden />
      <select value={club} disabled={bezig} aria-label="Kies je club" onChange={(e) => kies(e.target.value)}>
        <option value="">Kies je club</option>
        {clubs.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <ChevronDown size={18} aria-hidden />
    </label>
  )
}
