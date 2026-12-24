'use client'

import { BellRing, Check, CircleHelp, X } from 'lucide-react'
import { useState } from 'react'

import { toast } from '@/components/Toaster'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { laatsteWint } from '@/lib/laatste-wint'
import { stuurKomt } from '@/lib/wie-komt-client'
import type { Komt, WedstrijdKomt } from '@/lib/wie-komt'

const volgende = (a: Komt | null): Komt | null => (a == null ? 'ja' : a === 'ja' ? 'nee' : null)
const VOLGORDE = { ja: 0, open: 1, nee: 2 }
const WOORD = { ja: 'komt', nee: 'komt niet', open: 'geen antwoord' }

export function WieKomt({ lijst }: { lijst: WedstrijdKomt[] }) {
  const ploegen = [...new Map(lijst.map((w) => [w.teamId, w.ploeg])).entries()]
  const [ploeg, setPloeg] = useState<number | null>(null)
  const [eigen, setEigen] = useState<Record<string, Komt | null>>({})
  const [gevraagd, setGevraagd] = useState<Set<string>>(new Set())

  const [bewaar] = useState(() =>
    laatsteWint<Komt | null>(stuurKomt, (k, bewaard, fout) => {
      setEigen((s) => ({ ...s, [k]: bewaard }))
      toast('error', fout instanceof TypeError ? 'Geen verbinding' : fout.message)
    }),
  )
  const zet = (matchId: number, playerId: number, vorig: Komt | null) => {
    const k = `${matchId}|${playerId}`
    const a = volgende(vorig)
    setEigen((s) => ({ ...s, [k]: a }))
    void bewaar(k, a, vorig)
  }

  const vraag = async (w: WedstrijdKomt) => {
    const k = `${w.matchId}|${w.teamId}`
    setGevraagd((s) => new Set(s).add(k))
    try {
      const res = await fetch('/api/wie-komt/herinnering', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ matchId: w.matchId, teamId: w.teamId }),
      })
      const d = (await res.json().catch(() => ({}))) as { error?: string; verwittigd?: number }
      if (!res.ok) throw new Error(d.error ?? 'Mislukt')
      toast(d.verwittigd ? 'success' : 'info', d.verwittigd ? `${d.verwittigd} herinnerd` : 'Niemand met een login')
    } catch (err) {
      setGevraagd((s) => new Set([...s].filter((x) => x !== k)))
      toast('error', (err as Error).message)
    }
  }

  return (
    <div className="wk">
      {ploegen.length > 1 && (
        <div className="wk-ploegen" role="group" aria-label="Ploeg">
          {[[null, 'Alle'] as const, ...ploegen].map(([id, n]) => (
            <button key={String(id)} type="button" aria-pressed={ploeg === id} onClick={() => setPloeg(id)}>
              {n}
            </button>
          ))}
        </div>
      )}
      <div className="wk-lijst">
        {lijst
          .filter((w) => ploeg == null || w.teamId === ploeg)
          .map((w) => {
            const spelers = w.spelers.map((s) => {
              const k = `${w.matchId}|${s.id}`
              return { ...s, antwoord: k in eigen ? eigen[k] : s.antwoord }
            })
            const tel = (a: Komt | null) => spelers.filter((s) => s.antwoord === a).length
            const k = `${w.matchId}|${w.teamId}`
            return (
              <article key={k} className="wk-kaart">
                <header>
                  <div>
                    <small>
                      {formatDateBE(w.aftrap, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatTimeBE(w.aftrap)} · {w.ploeg}
                    </small>
                    <h2>
                      {w.thuis} – {w.uit}
                    </h2>
                  </div>
                  <button type="button" className="wk-bel" disabled={!tel(null) || gevraagd.has(k)} aria-label="Herinner wie niet antwoordde" title="Herinner wie niet antwoordde" onClick={() => vraag(w)}>
                    <BellRing size={18} aria-hidden />
                  </button>
                </header>
                <p className="wk-telling">
                  <b className={`ja${tel('ja') < 4 ? ' krap' : ''}`}>
                    <Check size={16} strokeWidth={3} aria-label="komt" /> {tel('ja')}
                  </b>
                  <b className="nee">
                    <X size={16} strokeWidth={3} aria-label="komt niet" /> {tel('nee')}
                  </b>
                  <b>
                    <CircleHelp size={16} aria-label="geen antwoord" /> {tel(null)}
                  </b>
                </p>
                <ul>
                  {/* Volgorde van bij het laden: een naam springt niet weg terwijl je erop tikt. */}
                  {spelers
                    .map((s, i) => ({ s, bij: VOLGORDE[w.spelers[i].antwoord ?? 'open'] }))
                    .sort((a, b) => a.bij - b.bij || a.s.naam.localeCompare(b.s.naam))
                    .map(({ s }) => (
                      <li key={s.id}>
                        <button type="button" className={s.antwoord ?? 'open'} aria-label={`${s.naam}: ${WOORD[s.antwoord ?? 'open']}`} onClick={() => zet(w.matchId, s.id, s.antwoord)}>
                          {s.antwoord === 'ja' ? <Check size={14} strokeWidth={3} aria-hidden /> : s.antwoord === 'nee' ? <X size={14} strokeWidth={3} aria-hidden /> : null}
                          {s.naam}
                        </button>
                      </li>
                    ))}
                </ul>
              </article>
            )
          })}
      </div>
    </div>
  )
}
