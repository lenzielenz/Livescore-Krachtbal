'use client'

import { useState } from 'react'

import { toast } from './Toaster'

/** Bewaart het nummer op het blad van deze wedstrijd. Lukt het niet, dan zegt een melding waarom. */
export async function bewaarNummer(matchId: number | string, side: 'home' | 'away', player: number, rugnummer: number): Promise<boolean> {
  const r = await fetch(`/api/matchsheet/${matchId}/rugnummer`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ side, player, rugnummer }) }).catch(() => null)
  if (r?.ok) return true
  toast('error', ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Geen verbinding. Probeer opnieuw.')
  return false
}

/** Het rugnummer van één speler, enkel voor deze wedstrijd: aantikken, typen, klaar. Mag het niet, dan staat het oude er terug. */
export function Rugnummer({ nr, naam, onZet, className = 'rugnr' }: { nr: number | null; naam: string; onZet: (n: number) => boolean | Promise<boolean>; className?: string }) {
  const [tekst, setTekst] = useState<string | null>(null)
  const klaar = async () => {
    const n = Number(tekst)
    if (tekst != null && tekst !== '' && n !== nr) await onZet(n)
    setTekst(null)
  }
  return (
    <input
      className={className}
      inputMode="numeric"
      maxLength={3}
      autoComplete="off"
      enterKeyHint="done"
      aria-label={`Rugnummer van ${naam}`}
      placeholder="–"
      value={tekst ?? (nr || '')}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setTekst(e.target.value.replace(/\D/g, ''))}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={() => void klaar()}
    />
  )
}
