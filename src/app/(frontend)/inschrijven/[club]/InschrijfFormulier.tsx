'use client'

import { CircleCheckBig } from 'lucide-react'
import { type FormEvent, useState } from 'react'

import { HelpKeuze } from '@/components/HelpKeuze'
import type { Helpt } from '@/lib/helpen'
import { post } from '@/lib/post'
import { leeftijd } from '@/lib/registratie'

export function InschrijfFormulier({ clubId, emailVanaf }: { clubId: number; emailVanaf: number }) {
  const [geboren, setGeboren] = useState('')
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState('')
  const [klaar, setKlaar] = useState('')
  const [helpt, setHelpt] = useState<Helpt[]>([])
  const jaar = geboren ? leeftijd(geboren) : null
  const kind = jaar != null && jaar < 18

  const verstuur = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBezig(true)
    setFout('')
    try {
      await post('/api/inschrijven', { ...Object.fromEntries(f), clubId, akkoord: f.has('akkoord'), toestemmingFoto: f.has('toestemmingFoto'), helpt })
      setKlaar(String(f.get('voornaam')))
    } catch (err) {
      setFout((err as Error).message)
    } finally {
      setBezig(false)
    }
  }

  if (klaar) {
    return (
      <div className="lw-klaar" role="status">
        <CircleCheckBig size={54} aria-hidden />
        <h2>{klaar} is aangemeld</h2>
        <p>De club bekijkt de aanvraag.</p>
        <button type="button" className="lw-knop" onClick={() => { setKlaar(''); setGeboren(''); setHelpt([]) }}>
          Nog iemand inschrijven
        </button>
      </div>
    )
  }

  return (
    <form className="lw-form" onSubmit={verstuur}>
      <div className="lw-keuze" role="radiogroup" aria-label="Soort lid">
        <label><input type="radio" name="soortLid" value="speler" defaultChecked /> <span>Ik speel</span></label>
        <label><input type="radio" name="soortLid" value="lid" /> <span>Ik speel niet</span></label>
      </div>
      <label>Voornaam<input name="voornaam" required maxLength={60} autoComplete="given-name" /></label>
      <label>Naam<input name="achternaam" required maxLength={60} autoComplete="family-name" /></label>
      <label>Geboren op<input name="birthDate" type="date" required value={geboren} onChange={(e) => setGeboren(e.target.value)} autoComplete="bday" /></label>
      <div className="lw-keuze" role="radiogroup" aria-label="Geslacht">
        <label><input type="radio" name="geslacht" value="m" required /> <span>M</span></label>
        <label><input type="radio" name="geslacht" value="v" /> <span>V</span></label>
      </div>
      {kind && (
        <fieldset className="lw-ouder">
          <legend>Ouder</legend>
          <label>Naam<input name="ouderNaam" required maxLength={80} autoComplete="name" /></label>
          <label>Telefoon<input name="ouderTelefoon" type="tel" required maxLength={25} autoComplete="tel" /></label>
          <label>E-mail<input name="ouderEmail" type="email" required maxLength={120} autoComplete="email" /></label>
          <label>E-mail tweede ouder <small>(mag leeg)</small><input name="ouder2Email" type="email" maxLength={120} autoComplete="off" /></label>
        </fieldset>
      )}
      <label>{kind ? <>E-mail kind {jaar < emailVanaf && <small>(mag leeg)</small>}</> : 'E-mail'}<input name="email" type="email" required={!kind || jaar >= emailVanaf} maxLength={120} autoComplete={kind ? 'off' : 'email'} /></label>
      <label>{kind ? <>Telefoon kind <small>(mag leeg)</small></> : 'Telefoon'}<input name="telefoon" type="tel" required={!kind} maxLength={25} autoComplete="tel" /></label>
      <label>Straat en nummer<input name="straat" required maxLength={100} autoComplete="street-address" /></label>
      <div className="lw-rij">
        <label>Postcode<input name="postcode" required inputMode="numeric" maxLength={10} autoComplete="postal-code" /></label>
        <label>Gemeente<input name="gemeente" required maxLength={60} autoComplete="address-level2" /></label>
      </div>
      <div className="lw-help">
        <span>{kind ? 'Wil je als ouder helpen?' : 'Wil je helpen?'} <small>(mag leeg)</small></span>
        <HelpKeuze gekozen={helpt} onKies={setHelpt} />
      </div>
      <label>Nog iets? <small>(mag leeg)</small><input name="opmerking" maxLength={300} /></label>
      <input name="website" className="lw-verborgen" tabIndex={-1} autoComplete="off" aria-hidden />
      <label className="lw-vink"><input type="checkbox" name="toestemmingFoto" /> <span>Foto&apos;s mogen gepubliceerd worden</span></label>
      <label className="lw-vink"><input type="checkbox" name="akkoord" required /> <span>De club mag deze gegevens gebruiken voor het lidmaatschap</span></label>
      {fout && <p className="lw-fout" role="alert">{fout}</p>}
      <button className="lw-knop" disabled={bezig}>{bezig ? 'Even…' : 'Inschrijven'}</button>
    </form>
  )
}
