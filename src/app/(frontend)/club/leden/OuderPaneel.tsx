'use client'

import { useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import type { ClubLid } from './leden-types'
import { KinderKiezen, type Ouder } from './OuderKind'
import { stuur } from './LidPaneel'

export type Soort = 'speler' | 'lid' | 'ouder'
const SOORTEN: [Soort, string][] = [
  ['speler', 'Speler'],
  ['lid', 'Speelt niet'],
  ['ouder', 'Ouder'],
]

/** Wie voeg je toe? Elk van de drie vraagt andere dingen. */
export function SoortKeuze({ soort, onKies }: { soort: Soort; onKies: (s: Soort) => void }) {
  return (
    <div className="fk-tegels drie" role="group" aria-label="Wie voeg je toe?">
      {SOORTEN.map(([s, label]) => (
        <button key={s} type="button" aria-pressed={soort === s} onClick={() => onKies(s)}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** Een ouder: naam, adres en zijn kind(eren). Hij krijgt een login en ziet het dossier van zijn kind. */
export function OuderPaneel({ ouder, leden, onSoort, onSluit, onBewaard }: { ouder: Ouder | null; leden: ClubLid[]; onSoort: (s: Soort) => void; onSluit: () => void; onBewaard: () => void }) {
  const [naam, setNaam] = useState(ouder?.naam ?? '')
  const [email, setEmail] = useState(ouder?.email ?? '')
  const [kinderen, setKinderen] = useState(ouder?.kinderen ?? [])
  const [bezig, setBezig] = useState(false)
  const klaar = email.trim() !== '' && (ouder ? true : naam.trim() !== '' && kinderen.length > 0)

  const bewaar = async () => {
    setBezig(true)
    const r = await stuur('/api/club/leden', { actie: 'ouder', naam, email, kinderen })
    setBezig(false)
    if (!r.ok) return toast('error', String(r.data.error ?? 'Bewaren mislukt.'))
    toast('success', ouder ? 'Bewaard.' : 'Toegevoegd. De ouder krijgt een mail om in te loggen.')
    onBewaard()
    onSluit()
  }
  return (
    <FedDialoog titel={ouder ? ouder.naam || ouder.email : 'Nieuw lid'} onClose={onSluit} breed>
      <form
        className="lp"
        onSubmit={(e) => {
          e.preventDefault()
          if (klaar) void bewaar()
        }}
      >
        {!ouder && (
          <section>
            <SoortKeuze soort="ouder" onKies={onSoort} />
          </section>
        )}
        <section>
          <h3>Ouder van</h3>
          <KinderKiezen leden={leden} gekozen={kinderen} onZet={setKinderen} bezig={bezig} />
        </section>
        <fieldset disabled={bezig}>
          <h3>Gegevens</h3>
          <div className="lp-velden">
            <label>
              <span>Naam</span>
              <input value={naam} autoComplete="off" disabled={ouder != null} onChange={(e) => setNaam(e.target.value)} />
            </label>
            <label>
              <span>E-mailadres</span>
              <input value={email} type="email" autoComplete="off" disabled={ouder != null} onChange={(e) => setEmail(e.target.value)} />
            </label>
          </div>
        </fieldset>
        <footer className="lp-voet">
          <button type="submit" className="hoofd" disabled={bezig || !klaar}>
            {bezig ? 'Bezig…' : ouder ? 'Bewaar' : 'Toevoegen'}
          </button>
        </footer>
      </form>
    </FedDialoog>
  )
}
