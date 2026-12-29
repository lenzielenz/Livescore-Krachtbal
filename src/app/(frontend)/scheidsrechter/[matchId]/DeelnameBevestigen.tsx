'use client'

import { useState } from 'react'

import Ic from '@/components/Ic'
import { toast } from '@/components/Toaster'
import type { DeelnameRij } from '@/lib/deelname'

/** `voorstel`: wie speelde volgens het veld en de wissels, of zoals de scheidsrechter het verbeterde (lib/deelname.ts). */
export type DeelnameKant = { side: 'home' | 'away'; teamNaam: string; spelers: DeelnameRij[]; voorstel: number[] }

// Wie effectief speelde (O-markering op het blad): het komt bij elke speler terecht ("Selecties / gespeeld" op de
// spelerspagina) en telt mee voor bv. het minimum aantal wedstrijden voor het referendum. Het systeem weet het uit het veld
// en de wissels, dus dit staat dicht; de scheidsrechter opent het enkel om iets te verbeteren. Na een wedstrijd op papier
// (`bekend` is dan false) duidt hij het hier wel aan.
export function DeelnameBevestigen({ matchId, kanten, bekend, vergrendeld }: { matchId: string; kanten: DeelnameKant[]; bekend: boolean; vergrendeld: boolean }) {
  const [gekozen, setGekozen] = useState<Record<'home' | 'away', Set<number>>>(() => ({
    home: new Set(kanten.find((k) => k.side === 'home')?.voorstel),
    away: new Set(kanten.find((k) => k.side === 'away')?.voorstel),
  }))
  const [bewaard, setBewaard] = useState(true)
  const [bezig, setBezig] = useState(false)

  const wissel = (side: 'home' | 'away', id: number) => {
    setBewaard(false)
    setGekozen((g) => {
      const n = new Set(g[side])
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return { ...g, [side]: n }
    })
  }

  const bewaar = async () => {
    setBezig(true)
    try {
      const res = await fetch(`/api/matchsheet/${matchId}/deelname`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ home: [...gekozen.home], away: [...gekozen.away] }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) return toast('error', d.error ?? 'Bewaren mislukt.')
      setBewaard(true)
      toast('success', 'Bewaard.')
    } finally {
      setBezig(false)
    }
  }

  return (
    <details className="sr-uitzondering" id="deelname" open={!bekend}>
      <summary>
        <Ic>👥</Ic> Wie speelde{bekend ? `: ${gekozen.home.size} + ${gekozen.away.size}` : '? Duid aan'}
      </summary>
      <div className="wb-grid">
        {kanten.map((k) => (
          <div key={k.side}>
            <h3 style={{ margin: '6px 0' }}>
              {k.teamNaam} <span className="wb-sub">· {gekozen[k.side].size}</span>
            </h3>
            {k.spelers.length === 0 ? (
              <p className="wb-sub">Geen selectie op het blad.</p>
            ) : (
              <ul className="wb-rows">
                {k.spelers.map((s) => (
                  <li
                    key={s.id}
                    className={`wb-row ${gekozen[k.side].has(s.id) ? 'on' : ''}`}
                    onClick={() => !vergrendeld && wissel(k.side, s.id)}
                    aria-disabled={vergrendeld}
                  >
                    <input type="checkbox" readOnly checked={gekozen[k.side].has(s.id)} disabled={vergrendeld} aria-label={`${s.naam} speelde`} />
                    <strong className="num">{s.rugnummer ?? '–'}</strong>
                    <span className="nm">{s.naam}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {!vergrendeld && (
        <button type="button" className="wb-btn wb-btn-primary" disabled={bezig || (bekend && bewaard)} onClick={bewaar} style={{ marginTop: 10 }}>
          {bezig ? 'Bezig…' : 'Bewaar'}
        </button>
      )}
    </details>
  )
}
