'use client'

import { Star } from 'lucide-react'
import { useState } from 'react'

import Ic from '@/components/Ic'
import { Blad } from '@/components/Blad'
import { formatDateBE } from '@/lib/datetime'
import { CRITERIA, CRITERIUM, type Criterium, type Scores, SR_FASEN, type SrFase } from '@/lib/sr-loopbaan'
import type { Evaluatie, SrDossier, TeBeoordelen } from '@/lib/sr-loopbaan-server'
import '@/components/vlak.css'
import '@/components/sr-dossier.css'

const WEG: { k: SrFase; i: string; t: string }[] = [
  { k: 'theorie', i: '📖', t: 'Theorie' },
  { k: 'praktijk', i: '🤾', t: 'Praktijk' },
  { k: 'stage', i: '⭐', t: 'Stage' },
  { k: 'brevet', i: '🏅', t: 'Brevet' },
]

/** De vier stappen naar het brevet, met waar deze persoon staat. */
export function SrWeg({ d }: { d: SrDossier }) {
  const nu = SR_FASEN.indexOf(d.fase)
  return (
    <ol className="sd-weg">
      {WEG.map((w, i) => {
        const klaar = d.fase === 'brevet' || nu > i
        const hier = !klaar && (d.fase === w.k || (d.fase === 'toekennen' && w.k === 'brevet'))
        return (
          <li key={w.k} className={klaar ? 'klaar' : hier ? 'nu' : ''} aria-current={hier ? 'step' : undefined}>
            <span aria-hidden><Ic>{w.i}</Ic></span>
            {w.t}
            {w.k === 'stage' && d.loopbaan?.gestart && !d.loopbaan.brevetOp ? ` ${d.gunstig}/${d.loopbaan.stageDoel}` : ''}
          </li>
        )
      })}
    </ol>
  )
}

export function Evaluaties({ lijst }: { lijst: Evaluatie[] }) {
  return (
    <>
      {lijst.map((e) => (
        <article key={e.id} className="sd-eval">
          <header>
            <span className="sd-cijfer">{String(e.cijfer).replace('.', ',')}</span>
            <span className="wie">
              {e.wat}
              <small>
                {e.door} · {formatDateBE(e.op)}
              </small>
            </span>
            {e.stage && <span className={`vk-pil ${e.gunstig ? 'groen' : 'rood'}`}>{e.gunstig ? 'Gunstig' : 'Nog niet'}</span>}
          </header>
          <div className="sd-scores">
            {CRITERIA.map((c) => (
              <span key={c} title={CRITERIUM[c].t}>
                <i aria-hidden style={{ fontStyle: 'normal' }}>
                  <Ic>{CRITERIUM[c].i}</Ic>
                </i>
                {e.scores[c] ?? '–'}
              </span>
            ))}
          </div>
          {e.tekst && <p>{e.tekst}</p>}
        </article>
      ))}
    </>
  )
}

/** Beoordelen na een wedstrijd: vijf keer tikken, gunstig of niet, en eventueel een zin. */
export function EvalueerBlad({ naam, stage, wedstrijden, bezig, fout, onDicht, onStuur }: { naam: string; stage: boolean; wedstrijden: TeBeoordelen[]; bezig: boolean; fout: string; onDicht: () => void; onStuur: (v: Record<string, unknown>) => void }) {
  const [match, setMatch] = useState<number | null>(wedstrijden[0]?.match ?? null)
  const [wat, setWat] = useState('')
  const [scores, setScores] = useState<Scores>({})
  const [gunstig, setGunstig] = useState<boolean | null>(null)
  const [tekst, setTekst] = useState('')
  const klaar = CRITERIA.every((c) => scores[c]) && (!stage || gunstig != null) && (match != null || wat.trim().length >= 3)
  return (
    <Blad titel={naam} ploeg="Beoordelen" onDicht={onDicht}>
      {wedstrijden.length > 0 ? (
        <div className="vk-chips wrap">
          {wedstrijden.slice(0, 8).map((w) => (
            <button key={w.match} type="button" className="vk-chip" aria-pressed={match === w.match} onClick={() => setMatch(w.match)}>
              {w.wat}
              <i>{formatDateBE(w.datum, { day: 'numeric', month: 'short' })}</i>
            </button>
          ))}
        </div>
      ) : (
        <label className="vk-veld">
          Welke wedstrijd?
          <input value={wat} onChange={(e) => setWat(e.target.value)} maxLength={120} />
        </label>
      )}
      <div className="sd-crit">
        {CRITERIA.map((c: Criterium) => (
          <div key={c} role="group" aria-label={CRITERIUM[c].t}>
            <b>
              <span aria-hidden><Ic>{CRITERIUM[c].i}</Ic></span> {CRITERIUM[c].t}
            </b>
            <span className="sd-punten">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className={(scores[c] ?? 0) >= n ? 'aan' : ''} aria-label={`${CRITERIUM[c].t}: ${n} op 5`} aria-pressed={scores[c] === n} onClick={() => setScores({ ...scores, [c]: n })}>
                  {n}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
      {stage && (
        <div className="sd-oordeel">
          <button type="button" className="ja" aria-pressed={gunstig === true} onClick={() => setGunstig(true)}>
            <Ic>👍</Ic> Gunstig
          </button>
          <button type="button" className="nee" aria-pressed={gunstig === false} onClick={() => setGunstig(false)}>
            <Ic>👎</Ic> Nog niet
          </button>
        </div>
      )}
      <label className="vk-veld">
        Wat ging goed, wat kan beter?
        <textarea rows={3} value={tekst} onChange={(e) => setTekst(e.target.value)} maxLength={3000} />
      </label>
      {fout && (
        <p className="vk-meld fout" role="alert">
          {fout}
        </p>
      )}
      <button type="button" className="pb-knop vol" disabled={bezig || !klaar} onClick={() => onStuur({ match, wat, scores, gunstig: gunstig === true, tekst })}>
        <Star size={20} aria-hidden /> Bewaren
      </button>
    </Blad>
  )
}
