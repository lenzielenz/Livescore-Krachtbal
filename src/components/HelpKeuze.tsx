'use client'

import { HELPT, type Helpt } from '@/lib/helpen'
import './help-keuze.css'

/** Waar wil je helpen? Tikken is kiezen, niets hoeft. */
export function HelpKeuze({ gekozen, onKies }: { gekozen: Helpt[]; onKies: (h: Helpt[]) => void }) {
  return (
    <div className="hk" role="group" aria-label="Waar wil je helpen?">
      {(Object.keys(HELPT) as Helpt[]).map((h) => {
        const aan = gekozen.includes(h)
        return (
          <button key={h} type="button" aria-pressed={aan} onClick={() => onKies(aan ? gekozen.filter((x) => x !== h) : [...gekozen, h])}>
            {HELPT[h]}
          </button>
        )
      })}
    </div>
  )
}
