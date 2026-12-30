'use client'

import { useState } from 'react'

import { toast } from '@/components/Toaster'
import type { ScoreMode } from '@/lib/score-mode'
import './score-mode-switch.css'

const KEUZES: { mode: ScoreMode; titel: string; kort: string }[] = [
  { mode: 'supporters', titel: 'Supporters', kort: 'Wie ingelogd is, geeft de score door' },
  { mode: 'federatie', titel: 'Federatie', kort: 'Met opstelling, scheidsrechter en wedstrijdblad' },
]

/** De aantekenmodus van het hele platform. Geldt voor alle wedstrijden tegelijk, dus eerst bevestigen. */
export function ScoreModeSwitch({ initial }: { initial: ScoreMode }) {
  const [mode, setMode] = useState<ScoreMode>(initial)
  const [bezig, setBezig] = useState(false)

  const zetOm = async (k: (typeof KEUZES)[number]) => {
    if (bezig || k.mode === mode) return
    if (!confirm(`Alle wedstrijden overzetten naar "${k.titel}"?\n\n${k.kort}. Scores blijven staan.`)) return
    setBezig(true)
    try {
      const r = await fetch('/api/settings/score-mode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: k.mode }) })
      const d = (await r.json()) as { error?: string; mode?: ScoreMode }
      if (!r.ok || !d.mode) throw new Error(d.error ?? 'Omzetten mislukt.')
      setMode(d.mode)
      toast('success', `${k.titel} staat aan.`)
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBezig(false)
    }
  }

  return (
    <div className="sms" role="group" aria-label="Wie tekent aan?">
      {KEUZES.map((k) => (
        <button key={k.mode} type="button" aria-pressed={mode === k.mode} disabled={bezig} onClick={() => void zetOm(k)}>
          <b>{k.titel}</b>
          <small>{k.kort}</small>
        </button>
      ))}
    </div>
  )
}
