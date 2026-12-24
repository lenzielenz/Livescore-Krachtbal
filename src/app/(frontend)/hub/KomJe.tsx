'use client'

import { Check, X } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@/components/Toaster'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { laatsteWint } from '@/lib/laatste-wint'
import { stuurKomt } from '@/lib/wie-komt-client'
import type { Komt, MijnKomt } from '@/lib/wie-komt'

/** De komende wedstrijden van mezelf en mijn kinderen: komen of niet, met één tik. */
export function KomJe({ vragen }: { vragen: MijnKomt[] }) {
  const [eigen, setEigen] = useState<Record<string, Komt | null>>({})
  const meerdere = new Set(vragen.map((v) => v.playerId)).size > 1

  const [bewaar] = useState(() =>
    laatsteWint<Komt | null>(stuurKomt, (k, bewaard, fout) => {
      setEigen((s) => ({ ...s, [k]: bewaard }))
      toast('error', fout instanceof TypeError ? 'Geen verbinding' : fout.message)
    }),
  )
  const zet = (v: MijnKomt, a: Komt) => {
    const k = `${v.matchId}|${v.playerId}`
    const vorig = k in eigen ? eigen[k] : v.antwoord
    const nieuw = vorig === a ? null : a
    setEigen((s) => ({ ...s, [k]: nieuw }))
    void bewaar(k, nieuw, vorig)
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
