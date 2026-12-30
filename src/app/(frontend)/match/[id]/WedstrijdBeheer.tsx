'use client'

import { type FormEvent, useState } from 'react'

import { PloegVelden, type BeheerClub, type BeheerPloeg } from '@/components/PloegVelden'
import { useActie } from '@/components/use-actie'
import { naarInvoervelden } from '@/lib/wedstrijd-beheer'

export type { BeheerClub, BeheerPloeg }

// Wat de federatie zelf rechtzet op de wedstrijdpagina, elk als een stuk van "Aanpassen" (Aanpassen.tsx): dag en uur,
// forfait, en de naam, reeks of club van een ploeg.

/** Een nieuwe dag of een nieuw uur. Verwittigen is een keuze: een fout uit de import rechtzetten hoeft niemand te horen. */
export function DagUur({ matchId, datumIso, gepland }: { matchId: number; datumIso: string | null; gepland: boolean }) {
  const [bezig, doe] = useActie(`/api/match/${matchId}/beheer`)
  const start = naarInvoervelden(datumIso) ?? { datum: '', uur: '' }
  const [datum, setDatum] = useState(start.datum)
  const [uur, setUur] = useState(start.uur)
  const [verwittig, setVerwittig] = useState(false)
  const bewaar = (e: FormEvent) => {
    e.preventDefault()
    void doe({ action: 'tijdstip', datum, uur, verwittig: gepland && verwittig }, gepland && verwittig ? 'Bewaard, iedereen weet het' : 'Bewaard')
  }
  return (
    <form className="ap-vorm" onSubmit={bewaar}>
      <label className="half">Dag<input type="date" required value={datum} onChange={(e) => setDatum(e.target.value)} /></label>
      <label className="half">Uur<input type="time" required value={uur} onChange={(e) => setUur(e.target.value)} /></label>
      {gepland && <label className="ap-vink"><input type="checkbox" checked={verwittig} onChange={(e) => setVerwittig(e.target.checked)} />Verwittig iedereen</label>}
      <button className="vk-knop vol" disabled={bezig || (datum === start.datum && uur === start.uur)}>Bewaar</button>
    </form>
  )
}

/**
 * Wie gaf forfait? De niet-forfaiterende ploeg wint 30–0 (dubbel: 0–0), zie forfaitScore() in lib/standings.ts, en de
 * wedstrijd sluit af. Met "verwittig iedereen" loopt het als een gemeld forfait (lib/forfait.ts): reden erbij, en beide
 * clubs, de spelers en de scheidsrechter weten het.
 */
export function Forfait({ matchId, thuisNaam, uitNaam, huidig, gepland }: { matchId: number; thuisNaam: string; uitNaam: string; huidig: string; gepland: boolean }) {
  const [bezigBlad, blad] = useActie(`/api/matchsheet/${matchId}/referee`)
  const [bezigMeld, meld] = useActie(`/api/match/${matchId}/forfait`)
  const [keuze, setKeuze] = useState(huidig)
  const [verwittig, setVerwittig] = useState(false)
  const [reden, setReden] = useState('')
  const eenPloeg = keuze === 'thuis' || keuze === 'uit'
  const meldt = gepland && huidig === 'geen' && eenPloeg && verwittig
  const opties = [
    { v: 'thuis', l: thuisNaam || 'Thuisploeg' },
    { v: 'uit', l: uitNaam || 'Uitploeg' },
    { v: 'dubbel', l: 'Allebei' },
    ...(huidig !== 'geen' ? [{ v: 'geen', l: 'Toch geen forfait' }] : []),
  ]
  const bewaar = (e: FormEvent) => {
    e.preventDefault()
    if (meldt) void meld({ kant: keuze, reden }, 'Forfait gemeld, iedereen weet het')
    else void blad({ action: 'forfait', uitslag: keuze }, keuze === 'geen' ? 'Het forfait is weg' : 'Forfait bewaard')
  }
  return (
    <form className="ap-vorm" onSubmit={bewaar}>
      <div className="ap-keuze" role="group" aria-label="Wie geeft forfait?">
        {opties.map((o) => <button key={o.v} type="button" aria-pressed={keuze === o.v} onClick={() => setKeuze(o.v)}>{o.l}</button>)}
      </div>
      {gepland && huidig === 'geen' && eenPloeg && <label className="ap-vink"><input type="checkbox" checked={verwittig} onChange={(e) => setVerwittig(e.target.checked)} />Verwittig iedereen</label>}
      {meldt && <label>Reden<input required minLength={5} value={reden} placeholder="Te weinig spelers" onChange={(e) => setReden(e.target.value)} /></label>}
      <button className="vk-knop vol" disabled={bezigBlad || bezigMeld || keuze === huidig}>{keuze === 'geen' && huidig !== 'geen' ? 'Haal het forfait weg' : 'Zet het forfait'}</button>
    </form>
  )
}

/** Naam, reeks of club van één van beide ploegen. De velden zelf staan in PloegVelden: ze horen ook op de ploegpagina. */
export function Ploegen({ matchId, thuis, uit, clubs }: { matchId: number; thuis: BeheerPloeg; uit: BeheerPloeg; clubs: BeheerClub[] }) {
  const [bezig, doe] = useActie(`/api/match/${matchId}/beheer`)
  const [kant, setKant] = useState<'home' | 'away'>('home')
  const ploeg = kant === 'home' ? thuis : uit
  return (
    <div className="ap-vorm">
      <div className="ap-keuze" role="group" aria-label="Welke ploeg?">
        <button type="button" aria-pressed={kant === 'home'} onClick={() => setKant('home')}>{thuis.naam || 'Thuisploeg'}</button>
        <button type="button" aria-pressed={kant === 'away'} onClick={() => setKant('away')}>{uit.naam || 'Uitploeg'}</button>
      </div>
      <PloegVelden
        key={kant}
        titel=""
        ploeg={ploeg}
        club={clubs.find((c) => c.id === ploeg.clubId) ?? null}
        busy={bezig ? kant : null}
        sleutel={kant}
        bewaar={({ naam, clubId, reeks }) => doe({ action: 'ploeg', kant, naam, clubId, reeks }, 'Bewaard')}
        voetnoot="Geldt voor al haar wedstrijden."
      />
    </div>
  )
}
