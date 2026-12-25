'use client'

import { Check, Users } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'

import { OFFICIAL_LABELS, type OfficialFunctie, officialFieldStatus } from '@/lib/officials-rules'
import { Blad } from '../../scorekeeper/[id]/Ploegbladen'

// Wat de scheidsrechter vóór het indienen nog doet, op hetzelfde scherm als het tekenen: de namen van de officials, en
// enkel na een wedstrijd op papier wie speelde. Anders volgt dat uit het veld en de wissels en kan hij het verbeteren.

export type KantSpelers = { side: 'home' | 'away'; ploeg: string; kleur: string; spelers: { id: number; naam: string; kort: string; rugnummer: number | null }[] }
export type Gekozen = { home: number[]; away: number[] }

const stuur = async (pad: string, body: unknown): Promise<string | null> => {
  const r = await fetch(pad, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  if (r?.ok) return null
  return ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Geen verbinding. Probeer opnieuw.'
}

function Bewaar({ bezig, uit, fout, tekst }: { bezig: boolean; uit?: boolean; fout: string | null; tekst: string }) {
  return (
    <>
      {fout && (
        <p className="aft-melding fout" role="alert">
          {fout}
        </p>
      )}
      <button type="submit" className="pb-knop vol" disabled={bezig || uit}>
        <Check size={21} aria-hidden /> {bezig ? 'Bezig…' : tekst}
      </button>
    </>
  )
}

export function SpeeldeBlad({ matchId, kanten, begin, onKlaar, onDicht }: { matchId: string; kanten: KantSpelers[]; begin: Gekozen; onKlaar: (g: Gekozen) => void; onDicht: () => void }) {
  const [gekozen, setGekozen] = useState(begin)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const bewaar = async (e: FormEvent) => {
    e.preventDefault()
    setBezig(true)
    const f = await stuur(`/api/matchsheet/${matchId}/deelname`, gekozen)
    setBezig(false)
    setFout(f)
    if (!f) onKlaar(gekozen)
  }
  return (
    <Blad titel="Wie speelde?" onDicht={onDicht}>
      <form className="aft-form" onSubmit={bewaar}>
        {kanten.map((k) => (
          <fieldset key={k.side} style={{ '--pb': k.kleur } as React.CSSProperties}>
            <legend>
              {k.ploeg} <b>{gekozen[k.side].length}</b>
            </legend>
            <div className="pb-rij">
              {k.spelers.map((s) => {
                const aan = gekozen[k.side].includes(s.id)
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`pb-tegel bank${aan ? ' speelde' : ''}`}
                    aria-pressed={aan}
                    aria-label={`${s.rugnummer ?? ''} ${s.naam}`.trim()}
                    onClick={() => setGekozen((g) => ({ ...g, [k.side]: aan ? g[k.side].filter((x) => x !== s.id) : [...g[k.side], s.id] }))}
                  >
                    <b>{s.rugnummer ?? '–'}</b>
                    <span>{s.kort}</span>
                  </button>
                )
              })}
            </div>
          </fieldset>
        ))}
        <Bewaar bezig={bezig} fout={fout} uit={!gekozen.home.length || !gekozen.away.length} tekst="Klopt" />
      </form>
    </Blad>
  )
}

export function OfficialsBlad({ matchId, velden, begin, onKlaar, onDicht }: { matchId: string; velden: OfficialFunctie[]; begin: Record<string, string>; onKlaar: (o: Record<string, string>) => void; onDicht: () => void }) {
  const [namen, setNamen] = useState(begin)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const bewaar = async (e: FormEvent) => {
    e.preventDefault()
    setBezig(true)
    const f = await stuur(`/api/matchsheet/${matchId}/referee`, { action: 'officials', officials: namen })
    setBezig(false)
    setFout(f)
    if (!f) onKlaar(namen)
  }
  return (
    <Blad titel="Officials" onDicht={onDicht}>
      <form className="aft-form" onSubmit={bewaar}>
        {velden.map((k) => {
          const st = officialFieldStatus(k, namen)
          return (
            <label key={k}>
              {OFFICIAL_LABELS[k]}
              <span>
                <input value={namen[k] ?? ''} onChange={(e) => setNamen((n) => ({ ...n, [k]: e.target.value }))} placeholder="Voornaam en naam" autoComplete="off" autoCapitalize="words" enterKeyHint="next" maxLength={80} />
                {st === 'ok' && <Check size={20} aria-label="In orde" />}
              </span>
              {st === 'conflict' && <small>Een coach kan geen grensrechter zijn.</small>}
            </label>
          )
        })}
        <Bewaar bezig={bezig} fout={fout} uit={velden.some((k) => officialFieldStatus(k, namen) !== 'ok')} tekst="Klaar" />
      </form>
    </Blad>
  )
}

/** Een wissel vergeten te noteren? Dan verbetert de scheidsrechter wie speelde. */
export function SpeeldeWijzigen({ matchId, kanten, begin }: { matchId: string; kanten: KantSpelers[]; begin: Gekozen }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="wb-btn aft-wijzig" onClick={() => setOpen(true)}>
        <Users size={17} aria-hidden /> Wie speelde wijzigen
      </button>
      {open && (
        <SpeeldeBlad
          matchId={matchId}
          kanten={kanten}
          begin={begin}
          onKlaar={() => {
            setOpen(false)
            router.refresh()
          }}
          onDicht={() => setOpen(false)}
        />
      )}
    </>
  )
}
