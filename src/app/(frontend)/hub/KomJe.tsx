'use client'

import { Check, X } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@/components/Toaster'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import type { Komt, MijnKomt } from '@/lib/wie-komt'

/** De komende wedstrijden van mezelf en mijn kinderen: komen of niet, met één tik. */
export function KomJe({ vragen }: { vragen: MijnKomt[] }) {
  const [eigen, setEigen] = useState<Record<string, Komt | null>>({})
  const meerdere = new Set(vragen.map((v) => v.playerId)).size > 1

  const zet = async (v: MijnKomt, a: Komt) => {
    const k = `${v.matchId}|${v.playerId}`
    const vorig = k in eigen ? eigen[k] : v.antwoord
    const nieuw = vorig === a ? null : a
    setEigen((s) => ({ ...s, [k]: nieuw }))
    try {
      const res = await fetch('/api/wie-komt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ matchId: v.matchId, playerId: v.playerId, antwoord: nieuw }),
      })
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Niet bewaard')
    } catch (err) {
      setEigen((s) => ({ ...s, [k]: vorig }))
      toast('error', err instanceof TypeError ? 'Geen verbinding' : (err as Error).message)
    }
  }

  return (
    <section className="hub-sec">
      <h2 className="hub-h2">Kom je?</h2>
      <ul className="kj">
        {vragen.map((v) => {
          const k = `${v.matchId}|${v.playerId}`
          const a = k in eigen ? eigen[k] : v.antwoord
          const wat = `${v.thuis} – ${v.uit}`
          return (
            <li key={k} className={a ?? 'open'}>
              <span className="kj-wanneer">
                {formatDateBE(v.aftrap, { weekday: 'short', day: 'numeric', month: 'numeric' })}
                <strong>{formatTimeBE(v.aftrap)}</strong>
              </span>
              <span className="kj-wat">
                {meerdere && <b>{v.speler}</b>}
                {wat}
              </span>
              <button type="button" className="ja" aria-pressed={a === 'ja'} aria-label={`${v.speler} komt: ${wat}`} onClick={() => zet(v, 'ja')}>
                <Check size={20} strokeWidth={3} aria-hidden />
              </button>
              <button type="button" className="nee" aria-pressed={a === 'nee'} aria-label={`${v.speler} komt niet: ${wat}`} onClick={() => zet(v, 'nee')}>
                <X size={20} strokeWidth={3} aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
