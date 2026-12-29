'use client'

import { useRouter } from 'next/navigation'
import Ic from '@/components/Ic'

// Keuze waarover je voorspelt en het klassement loopt: de hele club, één ploeg, of de hele reeks.
export function ScopePicker({ scope, options }: { scope: string; options: { value: string; label: string }[] }) {
  const router = useRouter()
  return (
    <label className="vs-scope">
      <span aria-hidden><Ic>🎯</Ic></span>
      <select value={scope} onChange={(e) => router.push(`/club/voorspel?scope=${encodeURIComponent(e.target.value)}`)} aria-label="Waarover voorspellen">
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  )
}
