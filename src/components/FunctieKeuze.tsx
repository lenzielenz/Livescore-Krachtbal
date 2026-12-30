'use client'

import { FUNCTIES, ploegGroepen, type PloegKeuze } from '@/lib/functie-zin'
import './functie-keuze.css'

/** Welke functies heeft iemand in de club, en van welke ploeg is hij coach of trainer? Meer dan één mag. */
export function FunctieKeuze({
  naam,
  functies,
  ploegen,
  teams,
  bezig,
  speler,
  alleenSpeler,
  onZet,
}: {
  naam: string
  functies: string[]
  ploegen: number[]
  teams: PloegKeuze[]
  bezig: boolean
  /** In de ledenlijst staat op het lid zelf of hij speelt; de functies "speler" en "lid" vallen dan weg. */
  speler?: { aan: boolean; vast: boolean; zet: (aan: boolean) => void }
  alleenSpeler?: boolean
  onZet: (functies: string[], ploegen: number[]) => void
}) {
  const keuzes = alleenSpeler ? [] : speler ? FUNCTIES.filter((f) => f.value !== 'speler' && f.value !== 'lid') : FUNCTIES
  const wissel = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x])
  return (
    <>
      <div className="fk-tegels" role="group" aria-label={`Wat doet ${naam}?`}>
        {speler && (
          <button type="button" aria-pressed={speler.aan} disabled={bezig || speler.vast} onClick={() => speler.zet(!speler.aan)}>
            Speler
          </button>
        )}
        {keuzes.map((f) => (
          <button key={f.value} type="button" aria-pressed={functies.includes(f.value)} disabled={bezig} onClick={() => onZet(wissel(functies, f.value), ploegen)}>
            {/* Een zacht streepje: op een smalle gsm breekt het lange woord netjes. */}
            {f.label.replace('Jeugdv', 'Jeugd\u00adv')}
          </button>
        ))}
      </div>
      {!alleenSpeler && (functies.includes('coach') || functies.includes('trainer')) && teams.length > 0 && (
        <div className="fk-ploegen">
          <h3>Van welke ploeg?</h3>
          {ploegGroepen(teams).map((g) => (
            <div key={g.titel}>
              <h4>{g.titel}</h4>
              <div className="fk-tegels">
                {g.ploegen.map((t) => (
                  <button key={t.id} type="button" aria-pressed={ploegen.includes(t.id)} disabled={bezig} onClick={() => onZet(functies, wissel(ploegen, t.id))}>
                    {t.naam}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
