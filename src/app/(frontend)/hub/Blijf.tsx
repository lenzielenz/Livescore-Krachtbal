'use client'

import { Check, Pencil, X } from 'lucide-react'
import { type FormEvent, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { HelpKeuze } from '@/components/HelpKeuze'
import { useActie } from '@/components/use-actie'
import { formatDateBE } from '@/lib/datetime'
import type { MijnVerlenging } from '@/lib/verlengen'

/** Blijf je volgend seizoen? Eén tik; daarna kan je je gegevens nakijken en zeggen waar je wil helpen. */
export function Blijf({ lijst }: { lijst: MijnVerlenging[] }) {
  return (
    <section className="hub-sec">
      <h2 className="hub-h2">Blijf je? {lijst[0].seizoen}</h2>
      <ul className="kj">
        {lijst.map((v) => (
          <Rij key={v.playerId} v={v} />
        ))}
      </ul>
    </section>
  )
}

function Rij({ v }: { v: MijnVerlenging }) {
  const [bezig, doe] = useActie('/api/verlengen')
  const [open, setOpen] = useState(false)
  const [helpt, setHelpt] = useState(v.helpt)
  const kies = async (antwoord: 'ja' | 'nee') => {
    if ((await doe({ playerId: v.playerId, antwoord })) && antwoord === 'ja') setOpen(true)
  }
  const bewaar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (await doe({ ...Object.fromEntries(new FormData(e.currentTarget)), playerId: v.playerId, antwoord: 'ja', helpt }, 'Bewaard')) setOpen(false)
  }
  return (
    <li className={v.antwoord ? 'bl' : 'bl open'}>
      <div className="kj-wat">
        <b>{v.naam}</b>
        {v.club} · vóór {formatDateBE(`${v.tegen}T12:00:00Z`, { day: 'numeric', month: 'short' })}
      </div>
      {v.antwoord === 'ja' && (
        <button type="button" className="pas" aria-label={`Gegevens van ${v.naam}`} title="Gegevens nakijken" onClick={() => setOpen(true)}>
          <Pencil size={18} aria-hidden />
        </button>
      )}
      <button type="button" className="ja" aria-label={`${v.naam} blijft`} aria-pressed={v.antwoord === 'ja'} disabled={bezig} onClick={() => void kies('ja')}>
        <Check size={22} strokeWidth={3} aria-hidden />
      </button>
      <button type="button" className="nee" aria-label={`${v.naam} stopt`} aria-pressed={v.antwoord === 'nee'} disabled={bezig} onClick={() => void kies('nee')}>
        <X size={22} strokeWidth={3} aria-hidden />
      </button>
      {open && (
        <FedDialoog titel={`${v.naam} blijft 🎉`} onClose={() => setOpen(false)}>
          <form className="bl-form" onSubmit={bewaar}>
            <p>Klopt dit nog?</p>
            <label>Telefoon<input name="telefoon" type="tel" defaultValue={v.telefoon} maxLength={25} autoComplete="tel" /></label>
            <label>Straat en nummer<input name="straat" defaultValue={v.straat} maxLength={100} autoComplete="street-address" /></label>
            <div>
              <label>Postcode<input name="postcode" inputMode="numeric" defaultValue={v.postcode} maxLength={10} autoComplete="postal-code" /></label>
              <label>Gemeente<input name="gemeente" defaultValue={v.gemeente} maxLength={60} autoComplete="address-level2" /></label>
            </div>
            <p>Wil je helpen?</p>
            <HelpKeuze gekozen={helpt} onKies={setHelpt} />
            <label>Nog iets?<input name="nota" defaultValue={v.nota} maxLength={300} placeholder="Bv. enkel op zondag" /></label>
            <button type="submit" disabled={bezig}>Klopt</button>
          </form>
        </FedDialoog>
      )}
    </li>
  )
}
