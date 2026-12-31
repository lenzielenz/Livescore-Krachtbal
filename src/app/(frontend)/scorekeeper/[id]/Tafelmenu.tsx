'use client'

import { Check, Unlink } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'

import { Blad } from '@/components/Blad'
import type { SimpleSide } from '@/lib/simple-score'

// Wat je aan de aantekentafel zelden nodig hebt: het menu, een teller achteraf verbeteren en het veldscherm koppelen. Het
// schuift over het scherm in plaats van het langer te maken, zodat klok, doelpunten en wissel altijd op dezelfde plek staan.

export type MenuKeuze = { icoon: ReactNode; tekst: string; doe?: () => void; href?: string; /** Opent apart, zodat het aantekenen hier doorloopt. */ apart?: boolean; gevaar?: boolean }

export function MenuBlad({ keuzes, onDicht }: { keuzes: MenuKeuze[]; onDicht: () => void }) {
  return (
    <Blad titel="Menu" onDicht={onDicht}>
      <div className="tm-lijst">
        {keuzes.map((k) =>
          k.href ? (
            k.apart ? (
              <a key={k.tekst} href={k.href} target="_blank" rel="noreferrer" className="pb-knop" onClick={onDicht}>
                {k.icoon} {k.tekst}
              </a>
            ) : (
              <Link key={k.tekst} href={k.href} className="pb-knop">
                {k.icoon} {k.tekst}
              </Link>
            )
          ) : (
            <button key={k.tekst} type="button" className={`pb-knop${k.gevaar ? ' gevaar' : ''}`} onClick={k.doe}>
              {k.icoon} {k.tekst}
            </button>
          ),
        )}
      </div>
    </Blad>
  )
}

/** Een kruisje of een minuut waarop je te laat terugkomt: hier staan alle tellers met − en +. */
export type Teller = { soort: 'kruisje' | 'timeout'; side: SimpleSide } | { soort: 'scheids' }

function Stap({ n, max = Infinity, wat, onStap }: { n: number; max?: number; wat: string; onStap: (d: 1 | -1) => void }) {
  return (
    <span className="tm-stap">
      <button type="button" disabled={n <= 0} aria-label={`${wat} min`} onClick={() => onStap(-1)}>
        −
      </button>
      <b>{n}</b>
      <button type="button" disabled={n >= max} aria-label={`${wat} plus`} onClick={() => onStap(1)}>
        +
      </button>
    </span>
  )
}

export function TellersBlad({ namen, kruisjes, timeouts, scheids, onTel, onDicht }: { namen: Record<SimpleSide, string>; kruisjes: Record<SimpleSide, number>; timeouts: Record<SimpleSide, number>; scheids: number; onTel: (t: Teller, d: 1 | -1) => void; onDicht: () => void }) {
  return (
    <Blad titel="Kruisjes en minuten" onDicht={onDicht}>
      {(['home', 'away'] as const).map((side) => (
        <div key={side} className="tm-ploeg">
          <b>{namen[side]}</b>
          <p>
            <span>Kruisjes</span>
            <Stap n={kruisjes[side]} wat={`Kruisjes ${namen[side]}`} onStap={(d) => onTel({ soort: 'kruisje', side }, d)} />
          </p>
          <p>
            <span>Time-outs</span>
            <Stap n={timeouts[side]} max={2} wat={`Time-outs ${namen[side]}`} onStap={(d) => onTel({ soort: 'timeout', side }, d)} />
          </p>
        </div>
      ))}
      <div className="tm-ploeg">
        <p>
          <b>Scheidsrechter</b>
          <Stap n={scheids} wat="Scheidsrechterminuut" onStap={(d) => onTel({ soort: 'scheids' }, d)} />
        </p>
      </div>
      <button type="button" className="pb-knop vol" onClick={onDicht}>
        <Check size={21} aria-hidden /> Klaar
      </button>
    </Blad>
  )
}

export type VeldStand = 'los' | 'gekoppeld' | 'wachtrij'

/**
 * Veldscherm koppelen: de code die op de veld-tv staat invoeren, zodat dat scherm naar het scorebord van DEZE wedstrijd
 * springt (zie /club/veldscherm + api/veldscherm/koppel). Puur voor de tv, nooit kritiek pad: dus geen offline-wachtrij.
 * Verkeerde code of verkeerd veld? Meteen ontkoppelen (/api/veldscherm/ontkoppel), zonder eerst naar "Mijn club" te moeten.
 */
export function VeldschermBlad({ matchId, stand, onStand, onDicht }: { matchId: number; stand: VeldStand; onStand: (s: VeldStand) => void; onDicht: () => void }) {
  const [code, setCode] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const vraag = async (pad: 'koppel' | 'ontkoppel', body: Record<string, unknown>, mislukt: string) => {
    setBezig(true)
    setFout(null)
    try {
      const r = await fetch(`/api/veldscherm/${pad}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, matchId }) })
      const data = (await r.json().catch(() => ({}))) as { error?: string; outcome?: 'paired' | 'queued' }
      if (!r.ok) return setFout(data.error ?? mislukt)
      onStand(pad === 'ontkoppel' ? 'los' : data.outcome === 'queued' ? 'wachtrij' : 'gekoppeld')
      setCode('')
    } catch {
      setFout(`${mislukt} Probeer opnieuw.`)
    } finally {
      setBezig(false)
    }
  }
  return (
    <Blad titel={stand === 'los' ? 'Code op het veldscherm' : stand === 'wachtrij' ? 'Volgt zodra het veld vrij is' : 'Veldscherm gekoppeld'} onDicht={onDicht}>
      {stand === 'los' ? (
        <form
          className="tm-code"
          onSubmit={(e) => {
            e.preventDefault()
            void vraag('koppel', { code }, 'Koppelen mislukt.')
          }}
        >
          <input inputMode="numeric" autoComplete="off" autoFocus maxLength={6} placeholder="123456" aria-label="Code van zes cijfers" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          <button type="submit" className="pb-knop vol" disabled={bezig || code.length < 6}>
            Koppel
          </button>
        </form>
      ) : (
        <button type="button" className="pb-knop" disabled={bezig} onClick={() => void vraag('ontkoppel', {}, 'Ontkoppelen mislukt.')}>
          <Unlink size={19} aria-hidden /> {stand === 'wachtrij' ? 'Uit de wachtrij' : 'Ontkoppelen'}
        </button>
      )}
      {fout && (
        <p className="ssk-error" role="alert">
          {fout}
        </p>
      )}
    </Blad>
  )
}
