'use client'

import { Search, X } from 'lucide-react'
import { useState } from 'react'

import { leeftijd } from '@/lib/registratie'
import { kaal } from '@/lib/leden-lijst'
import type { ClubLid, Kind } from './leden-types'

export type Ouder = { email: string; naam: string; kinderen: number[] }

const jong = (l: Kind) => {
  const j = leeftijd(l.birthDate || null)
  return j == null || j < 18
}
/** De kinderen bij dit adres: zo staat het op hun fiche. */
export const kinderenVan = (email: string, leden: ClubLid[]) => {
  const e = email.trim().toLowerCase()
  return e ? leden.filter((l) => [l.ouderEmail, l.ouder2Email].some((o) => o.toLowerCase() === e)).map((l) => l.id) : []
}

/** Van wie is dit de ouder? Typ een paar letters en tik het kind aan. */
export function KinderKiezen({ leden, gekozen, onZet, bezig, behalve }: { leden: Kind[]; gekozen: number[]; onZet: (ids: number[]) => void; bezig: boolean; behalve?: number }) {
  const [q, setQ] = useState('')
  const zoek = kaal(q.trim())
  const kan = leden.filter((l) => l.id !== behalve && jong(l) && !gekozen.includes(l.id))
  const toon = zoek ? kan.filter((l) => kaal(l.naam).includes(zoek)).sort((a, b) => Number(kaal(b.naam).startsWith(zoek)) - Number(kaal(a.naam).startsWith(zoek))).slice(0, 6) : []
  return (
    <div className="ok">
      {gekozen.length > 0 && (
        <div className="ok-gekozen">
          {gekozen.map((id) => {
            const l = leden.find((x) => x.id === id)
            return (
              l && (
                <button key={id} type="button" disabled={bezig} aria-label={`${l.naam} weghalen`} onClick={() => onZet(gekozen.filter((x) => x !== id))}>
                  {l.naam} <X size={15} aria-hidden />
                </button>
              )
            )
          })}
        </div>
      )}
      <label className="ok-zoek">
        <Search size={18} aria-hidden />
        <input type="search" value={q} placeholder={gekozen.length ? 'Nog een kind' : 'Naam van het kind'} aria-label="Zoek een kind op naam" autoComplete="off" disabled={bezig} onChange={(e) => setQ(e.target.value)} />
      </label>
      {toon.length > 0 && (
        <ul>
          {toon.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => {
                  onZet([...gekozen, l.id])
                  setQ('')
                }}
              >
                {l.naam}
                {l.birthDate && <small>{l.birthDate.slice(0, 4)}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {zoek && !toon.length && <small className="ok-niets">Geen kind met die naam</small>}
    </div>
  )
}

/** Het adres van een ouder: kies iemand die we al kennen, of typ een nieuw adres. */
export function OuderVeld({ label, waarde, onZet, bekend }: { label: string; waarde: string; onZet: (email: string) => void; bekend: { naam: string; email: string }[] }) {
  const [open, setOpen] = useState(false)
  const zoek = kaal(waarde.trim())
  const naam = bekend.find((b) => b.email.toLowerCase() === waarde.trim().toLowerCase())?.naam
  const toon = open && zoek && !naam ? bekend.filter((b) => kaal(`${b.naam} ${b.email}`).includes(zoek)).slice(0, 4) : []
  return (
    <div
      className="ok lp-veld"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <label>
        <span>
          {label}
          {naam && <small>{naam}</small>}
        </span>
        <input value={waarde} inputMode="email" placeholder="Naam of e-mailadres" autoComplete="off" autoCapitalize="none" onFocus={() => setOpen(true)} onChange={(e) => onZet(e.target.value)} />
      </label>
      {toon.length > 0 && (
        <ul>
          {toon.map((b) => (
            <li key={b.email}>
              <button
                type="button"
                onClick={() => {
                  onZet(b.email)
                  setOpen(false)
                }}
              >
                {b.naam}
                <small>{b.email}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
