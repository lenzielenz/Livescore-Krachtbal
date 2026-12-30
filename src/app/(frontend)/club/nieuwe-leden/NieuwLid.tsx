'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'

import Ic from '@/components/Ic'
import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { MedischDocument } from '@/components/MedischDocument'
import { toast } from '@/components/Toaster'
import { type AgeCategory, categorieVoorGeboortedatum } from '@/lib/age-categories'
import type { MeegegevenDocument } from '@/lib/medisch-document'
import { ploegKeuze } from '@/lib/ploegen-verdelen'
import { post } from '@/lib/post'
import { leeftijd } from '@/lib/registratie'
import { SoortKeuze } from '../leden/OuderPaneel'
import '../lidgeld/lidgeld.css'

export type Ploeg = { id: number; naam: string; cat: AgeCategory; voor: 'm' | 'v' | null }
/** Een lid dat nog geen speler is: wat we al weten, staat al ingevuld. */
export type WordtSpeler = { id: number; voornaam: string; naam: string; birthDate: string; geslacht: string; email: string; ouderEmail: string; telefoon: string }
export type Account = { id: number; naam: string; email: string }

const API = '/api/club/intake'

/**
 * Een nieuw lid, in twee stappen: eerst is hij lid (naam en geboortedatum), met zijn gegevens erbij wordt hij speler. Stoppen
 * mag na de eerste stap: hij staat dan bij "Onderweg" en je gaat verder wanneer je wil.
 */
export function NieuwLid({ ploegen, startJaar, emailVanaf, lid: begin, account, onOuder, onSluit }: { ploegen: Ploeg[]; startJaar: number; emailVanaf: number; /** Meteen naar stap 2. */ lid?: WordtSpeler; /** Koos zelf jullie club. */ account?: Account; onOuder?: () => void; onSluit: () => void }) {
  const router = useRouter()
  const [lid, setLid] = useState<WordtSpeler | null>(begin ?? null)
  const [klaar, setKlaar] = useState<{ lidgeld: boolean; document: MeegegevenDocument | null } | null>(null)
  const sluit = () => {
    onSluit()
    router.refresh()
  }
  return (
    <FedDialoog titel={!lid ? 'Nieuw lid' : `${lid.voornaam} is ${klaar ? 'speler' : 'lid'}`} onClose={sluit}>
      {!lid ? (
        <StapLid account={account} onOuder={onOuder} onKlaar={setLid} />
      ) : !klaar ? (
        <StapSpeler key={lid.id} lid={lid} ploegen={ploegen} startJaar={startJaar} emailVanaf={emailVanaf} onKlaar={setKlaar} onSluit={sluit} />
      ) : (
        <div className="nl-klaar">
          <h3>Nu naar de dokter</h3>
          {klaar.document && <MedischDocument lid={lid.id} naam={lid.naam} voornaam={lid.voornaam} code={klaar.document.code} gemaild={klaar.document.gemaild} />}
          {klaar.lidgeld && <p>Lidgeld staat klaar.</p>}
          <div className={begin || account ? undefined : 'nl-twee'}>
            {!begin && !account && (
              <button
                type="button"
                onClick={() => {
                  setLid(null)
                  setKlaar(null)
                }}
              >
                Nog iemand
              </button>
            )}
            <button type="button" onClick={sluit}>Klaar</button>
          </div>
        </div>
      )}
    </FedDialoog>
  )
}

function StapLid({ account, onOuder, onKlaar }: { account?: Account; onOuder?: () => void; onKlaar: (l: WordtSpeler) => void }) {
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const [voor, ...rest] = (account?.naam ?? '').split(' ')

  const stuur = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    setBezig(true)
    setFout('')
    try {
      const r = await post<{ id: number }>(API, { stap: 'lid', ...f, ...(account ? { account: account.id } : {}) })
      onKlaar({ id: r.id, voornaam: f.voornaam!.trim(), naam: `${f.voornaam} ${f.achternaam}`.trim(), birthDate: f.birthDate!, geslacht: '', email: account?.email ?? '', ouderEmail: '', telefoon: '' })
    } catch (err) {
      setFout((err as Error).message)
      setBezig(false)
    }
  }
  return (
    <form className="nl-form" onSubmit={stuur} autoComplete="off">
      {onOuder && <SoortKeuze soort="lid" onKies={(s) => s === 'ouder' && onOuder()} />}
      <div className="nl-twee">
        <label>Voornaam<input name="voornaam" required maxLength={60} defaultValue={voor} /></label>
        <label>Naam<input name="achternaam" required maxLength={60} defaultValue={rest.join(' ')} /></label>
      </div>
      <label>Geboren<input name="birthDate" type="date" required /></label>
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
      <button className="hoofd" disabled={bezig}>{bezig ? 'Even…' : 'Maak lid'}</button>
    </form>
  )
}

function StapSpeler({ lid, ploegen, startJaar, emailVanaf, onKlaar, onSluit }: { lid: WordtSpeler; ploegen: Ploeg[]; startJaar: number; emailVanaf: number; onKlaar: (k: { lidgeld: boolean; document: MeegegevenDocument | null }) => void; onSluit: () => void }) {
  const [geslacht, setGeslacht] = useState<'m' | 'v' | null>(lid.geslacht === 'm' || lid.geslacht === 'v' ? lid.geslacht : null)
  const [ploeg, setPloeg] = useState('')
  const [metHoger, setMetHoger] = useState(false)
  const [later, setLater] = useState(false)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const jaar = leeftijd(lid.birthDate) ?? 18
  const cat = categorieVoorGeboortedatum(lid.birthDate, startJaar)
  // Enkel de ploegen waarin hij mag spelen. Is er maar één, dan staat die al aan.
  const { eerst, hoger, geen } = ploegKeuze(ploegen, cat, geslacht)
  const toon = metHoger ? [...eerst, ...hoger] : eerst
  const gekozen = !geslacht ? '' : toon.some((p) => String(p.id) === ploeg) ? ploeg : eerst.length === 1 ? String(eerst[0]!.id) : ''

  const doe = async (werk: () => Promise<void>) => {
    setBezig(true)
    setFout('')
    try {
      await werk()
    } catch (err) {
      setFout((err as Error).message)
      setBezig(false)
    }
  }
  const stuur = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    void doe(async () => onKlaar(await post<{ lidgeld: boolean; document: MeegegevenDocument | null }>(API, { stap: 'speler', id: lid.id, ...f, teamId: Number(gekozen || eerst[0]?.id), later })))
  }
  const speeltNiet = () =>
    doe(async () => {
      await post(API, { stap: 'speelt-niet', id: lid.id })
      toast('success', `${lid.voornaam} is lid en speelt niet.`)
      onSluit()
    })
  return (
    <form className="nl-form" onSubmit={stuur} autoComplete="off">
      <h3>Speelt {lid.voornaam} mee?</h3>
      <div className="nl-mv" role="radiogroup" aria-label="Geslacht">
        <label><input type="radio" name="geslacht" value="m" required defaultChecked={geslacht === 'm'} onChange={() => setGeslacht('m')} /><span>Man</span></label>
        <label><input type="radio" name="geslacht" value="v" defaultChecked={geslacht === 'v'} onChange={() => setGeslacht('v')} /><span>Vrouw</span></label>
      </div>
      {/* Man of vrouw bepaalt welke ploegen er kunnen: eerst dat, dan pas de keuze. */}
      {geslacht && (
        <div className="nl-ploegen" role="group" aria-label="Ploeg">
          {toon.map((p) => (
            <button key={p.id} type="button" aria-pressed={!later && gekozen === String(p.id)} onClick={() => { setPloeg(String(p.id)); setLater(false) }}>{p.naam}</button>
          ))}
          {!metHoger && hoger.length > 0 && <button type="button" onClick={() => setMetHoger(true)}>Hoger spelen…</button>}
          {toon.length + hoger.length > 1 && <button type="button" aria-pressed={later} onClick={() => setLater(true)}>Later verdelen</button>}
        </div>
      )}
      {geslacht && geen && cat && <p className="nl-geen">Jullie hebben geen ploeg voor {cat === 'senioren' ? 'volwassenen' : cat}. Dit is wat er het dichtst bij ligt.</p>}
      {jaar < 18 && <label>E-mail ouder<input name="ouderEmail" type="email" required maxLength={120} defaultValue={lid.ouderEmail} /></label>}
      {jaar >= Math.min(18, emailVanaf) && <label>{jaar < 18 ? 'E-mail speler' : 'E-mail'}<input name="email" type="email" required maxLength={120} defaultValue={lid.email} /></label>}
      <label>Telefoon<input name="telefoon" type="tel" maxLength={25} defaultValue={lid.telefoon} /></label>
      {fout && <p className="nl-fout" role="alert">{fout}</p>}
      <button className="hoofd" disabled={bezig || (!gekozen && !(later && geslacht))}>{bezig ? 'Even…' : 'Maak speler'}</button>
      <div className="nl-twee nl-anders">
        <button type="button" disabled={bezig} onClick={onSluit}>Later aanvullen</button>
        <button type="button" disabled={bezig} onClick={() => void speeltNiet()}>Speelt niet</button>
      </div>
    </form>
  )
}
