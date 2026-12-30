'use client'

import { Check, UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { MedischDocument } from '@/components/MedischDocument'
import { categorieVoorGeboortedatum } from '@/lib/age-categories'
import { post } from '@/lib/post'
import { ploegKeuze } from '@/lib/ploegen-verdelen'
import type { MeegegevenDocument } from '@/lib/medisch-document'
import { leeftijd } from '@/lib/registratie'
import type { Ploeg } from './NieuweLeden'

type Klaar = { id: number; naam: string; voornaam: string; lidgeld: boolean; document: MeegegevenDocument | null }

/** "Ik wil spelen": het korte formulier aan de balie, en meteen daarna het document voor de dokter. */
export function Balie({ ploegen, startJaar, emailVanaf }: { ploegen: Ploeg[]; startJaar: number; emailVanaf: number }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [klaar, setKlaar] = useState<Klaar | null>(null)
  const sluit = () => {
    setOpen(false)
    setKlaar(null)
    router.refresh()
  }
  return (
    <>
      <button type="button" className="nl-start" onClick={() => setOpen(true)}><UserPlus size={24} aria-hidden /> Nieuwe speler</button>
      {open && (
        <FedDialoog titel={klaar ? `${klaar.voornaam} is ingeschreven` : 'Nieuwe speler'} onClose={sluit}>
          {klaar ? (
            <div className="nl-klaar">
              <p className="nl-vink"><Check size={40} strokeWidth={3} aria-hidden /></p>
              <h3>Nu naar de dokter</h3>
              {klaar.document && <MedischDocument lid={klaar.id} naam={klaar.naam} voornaam={klaar.voornaam} code={klaar.document.code} gemaild={klaar.document.gemaild} />}
              {klaar.lidgeld && <p>Lidgeld staat klaar.</p>}
              <div className="nl-twee">
                <button type="button" onClick={() => setKlaar(null)}>Nog iemand</button>
                <button type="button" onClick={sluit}>Klaar</button>
              </div>
            </div>
          ) : (
            <Formulier ploegen={ploegen} startJaar={startJaar} emailVanaf={emailVanaf} onKlaar={setKlaar} />
          )}
        </FedDialoog>
      )}
    </>
  )
}

function Formulier({ ploegen, startJaar, emailVanaf, onKlaar }: { ploegen: Ploeg[]; startJaar: number; emailVanaf: number; onKlaar: (k: Klaar) => void }) {
  const [geboren, setGeboren] = useState('')
  const [geslacht, setGeslacht] = useState<'m' | 'v' | null>(null)
  const [ploeg, setPloeg] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const jaar = geboren ? leeftijd(geboren) : null
  const cat = jaar != null && jaar >= 3 ? categorieVoorGeboortedatum(geboren, startJaar) : null
  // Zodra de leeftijd (en M of V) er staat, blijven enkel de ploegen over waarin hij mag spelen. Eén ploeg? Dan staat die al aan.
  const [metHoger, setMetHoger] = useState(false)
  const { eerst, hoger, geen } = ploegKeuze(ploegen, cat, geslacht)
  const toon = metHoger ? [...eerst, ...hoger] : eerst
  const gekozen = toon.some((p) => String(p.id) === ploeg) ? ploeg : eerst.length === 1 ? String(eerst[0]!.id) : ''

  const stuur = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setBezig(true)
    setFout('')
    try {
      const r = await post<{ id: number; lidgeld: boolean; document: MeegegevenDocument | null }>('/api/club/intake', { ...f, teamId: Number(gekozen) })
      onKlaar({ id: r.id, naam: `${f.voornaam} ${f.achternaam}`, voornaam: String(f.voornaam), lidgeld: r.lidgeld, document: r.document })
    } catch (err) {
      setFout((err as Error).message)
      setBezig(false)
    }
  }
  return (
    <form className="nl-form" onSubmit={stuur} autoComplete="off">
      <div className="nl-twee">
        <label>Voornaam<input name="voornaam" required maxLength={60} /></label>
        <label>Naam<input name="achternaam" required maxLength={60} /></label>
      </div>
      <div className="nl-twee">
        <label>Geboren<input name="birthDate" type="date" required value={geboren} onChange={(e) => setGeboren(e.target.value)} /></label>
        <div className="nl-mv" role="radiogroup" aria-label="Geslacht">
          <label><input type="radio" name="geslacht" value="m" required onChange={() => setGeslacht('m')} /><span>M</span></label>
          <label><input type="radio" name="geslacht" value="v" onChange={() => setGeslacht('v')} /><span>V</span></label>
        </div>
      </div>
      <div className="nl-ploegen" role="group" aria-label="Ploeg">
        {toon.map((p) => (
          <button key={p.id} type="button" aria-pressed={gekozen === String(p.id)} onClick={() => setPloeg(String(p.id))}>{p.naam}</button>
        ))}
        {!metHoger && hoger.length > 0 && <button type="button" onClick={() => setMetHoger(true)}>Hoger spelen…</button>}
      </div>
      {geen && cat && <p className="nl-geen">Jullie hebben geen ploeg voor {cat === 'senioren' ? 'volwassenen' : cat}. Dit is wat er het dichtst bij ligt.</p>}
      {jaar != null && jaar < 18 && <label>E-mail ouder<input name="ouderEmail" type="email" required maxLength={120} /></label>}
      {jaar != null && (jaar >= 18 || jaar >= emailVanaf) && <label>{jaar < 18 ? 'E-mail speler' : 'E-mail'}<input name="email" type="email" required maxLength={120} /></label>}
      <label>Telefoon<input name="telefoon" type="tel" maxLength={25} /></label>
      {fout && <p className="nl-fout" role="alert">{fout}</p>}
      {/clubwissel/.test(fout) && (
        <button
          type="button"
          onClick={(e) => {
            const f = new FormData(e.currentTarget.form!)
            try {
              sessionStorage.setItem('clubwissel-persoon', JSON.stringify({ voornaam: f.get('voornaam'), achternaam: f.get('achternaam'), geboren: f.get('birthDate') }))
            } catch {
              // Dan vult hij het daar opnieuw in.
            }
            window.location.assign('/club/wissels')
          }}
        >
          <Ic>🔀</Ic> Clubwissel aanvragen
        </button>
      )}
      <button className="hoofd" disabled={bezig || !gekozen}>{bezig ? 'Even…' : 'Schrijf in'}</button>
    </form>
  )
}
