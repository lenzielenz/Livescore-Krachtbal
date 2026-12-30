'use client'

import { Check, ChevronDown, ChevronRight, Search, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { FunctieKeuze } from '@/components/FunctieKeuze'
import { Herstellink } from '@/components/Herstellink'
import { toast } from '@/components/Toaster'
import { functieZin, type PloegKeuze } from '@/lib/functie-zin'
import { post } from '@/lib/post'

import './club-team.css'

export type TeamRole = 'none' | 'club-lid' | 'club-medewerker'
export type PlayerOption = { id: number; name: string; shirtNumber: number | null }
export type Member = {
  id: number
  name: string | null
  email: string
  /** Null: jezelf. Je eigen rechten en account wijzig je hier niet. */
  role: TeamRole | null
  playerId: number | null
  functies: string[]
  functieTeams: number[]
}
export type TeamOption = PloegKeuze

const RECHT: { value: TeamRole; label: string; mag: string }[] = [
  { value: 'none', label: 'Supporter', mag: 'Volgt de wedstrijden' },
  { value: 'club-lid', label: 'Lid', mag: 'Ziet ook zijn eigen training' },
  { value: 'club-medewerker', label: 'Medewerker', mag: 'Tekent aan, maakt opstellingen en beheert de leden' },
]
const API = '/api/club/team'
const naamVan = (m: Member) => m.name || m.email.split('@')[0]!

/** Eén persoon: dichtgeklapt zie je wat hij doet, open wijzig je het. Elke tik bewaart zichzelf. */
function Persoon({ m, players, teams, openStart = false }: { m: Member; players: PlayerOption[]; teams: TeamOption[]; openStart?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(openStart)
  const [functies, setFuncties] = useState(m.functies)
  const [ploegen, setPloegen] = useState(m.functieTeams)
  const [rol, setRol] = useState(m.role)
  const [speler, setSpeler] = useState(m.playerId)
  const [bezig, setBezig] = useState(false)

  const bewaar = async (body: object, terug: () => void) => {
    setBezig(true)
    try {
      await post(API, { userId: m.id, ...body })
    } catch (e) {
      terug()
      toast('error', (e as Error).message)
    }
    setBezig(false)
  }
  const zetFunctie = (f: string[], t: number[]) => {
    const vorig = { functies, ploegen }
    setFuncties(f)
    setPloegen(t)
    void bewaar({ clubFuncties: f, functieTeams: t }, () => {
      setFuncties(vorig.functies)
      setPloegen(vorig.ploegen)
    })
  }
  const uitClub = async () => {
    if (!window.confirm(`${naamVan(m)} uit de club halen? De rol, de functies en de koppeling met een speler vervallen. Het account zelf blijft bestaan.`)) return
    setBezig(true)
    try {
      await post(API, { userId: m.id, remove: true })
      router.refresh()
    } catch (e) {
      toast('error', (e as Error).message)
      setBezig(false)
    }
  }

  const zin = functieZin(functies, ploegen, teams)
  const recht = RECHT.find((r) => r.value === rol)
  return (
    <li className="ct-persoon">
      <button type="button" className="ct-kop" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <b>{m.role == null ? 'Jij' : naamVan(m)}</b>
          <small className={zin.mist ? 'mist' : ''}>
            {zin.tekst || recht?.label || 'Nog geen functie'}
            {zin.mist && ' · kies nog een ploeg'}
          </small>
        </span>
        {rol === 'club-medewerker' && <em>Medewerker</em>}
        <ChevronDown size={20} aria-hidden />
      </button>
      {open && (
        <div className="ct-binnen">
          <FunctieKeuze naam={naamVan(m)} functies={functies} ploegen={ploegen} teams={teams} bezig={bezig} onZet={zetFunctie} />
          {rol != null && (
            <>
              <h3>Rechten</h3>
              <div className="fk-tegels drie">
                {RECHT.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    aria-pressed={rol === r.value}
                    disabled={bezig}
                    onClick={() => {
                      if (r.value === rol) return
                      const vorig = rol
                      setRol(r.value)
                      void bewaar({ role: r.value }, () => setRol(vorig))
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <p>{recht?.mag}</p>
              {players.length > 0 && (
                <label className="ct-speler">
                  Zijn spelersfiche
                  <select
                    value={speler ?? ''}
                    disabled={bezig}
                    onChange={(e) => {
                      const vorig = speler
                      const nieuw = e.target.value ? Number(e.target.value) : null
                      setSpeler(nieuw)
                      void bewaar({ playerId: nieuw ?? '' }, () => setSpeler(vorig))
                    }}
                  >
                    <option value="">Speelt niet</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shirtNumber != null ? `#${p.shirtNumber} ` : ''}
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="ct-voet">
                <span>{m.email}</span>
                <Herstellink userId={m.id} email={m.email} chipClassName="ct-knop" />
                <button type="button" className="ct-knop weg" disabled={bezig} onClick={() => void uitClub()}>
                  Uit de club
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  )
}

/** Iemand met een account die nog niet bij de club hoort. */
function Toevoegen() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [bezig, setBezig] = useState(false)
  if (!open)
    return (
      <button type="button" className="ct-erbij" onClick={() => setOpen(true)}>
        <UserPlus size={19} aria-hidden /> Iemand toevoegen
      </button>
    )
  return (
    <form
      className="ct-mail"
      onSubmit={async (e) => {
        e.preventDefault()
        setBezig(true)
        try {
          await post(API, { email: email.trim(), role: 'club-lid' })
          setEmail('')
          setOpen(false)
          toast('success', 'Toegevoegd')
          router.refresh()
        } catch (err) {
          toast('error', (err as Error).message)
        }
        setBezig(false)
      }}
    >
      <input type="email" required autoFocus placeholder="E-mailadres van zijn account" aria-label="E-mailadres" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button type="submit" disabled={bezig}>
        <Check size={20} aria-hidden /> Voeg toe
      </button>
    </form>
  )
}

export type Wachtend = { id: number; naam: string; functies: string[]; teams: number[] }

export function ClubTeamManager({ members, players, teams, wachtend, ik }: { members: Member[]; players: PlayerOption[]; teams: TeamOption[]; wachtend: Wachtend[]; ik: Member }) {
  const [zoek, setZoek] = useState('')
  // Wie iets doet staat eerst; de volgorde blijft staan terwijl je wijzigt.
  const lijst = useMemo(() => {
    const doet = (m: Member) => (m.functies.some((f) => f !== 'speler' && f !== 'lid') ? 0 : m.role === 'club-medewerker' ? 1 : m.role === 'club-lid' || m.functies.length ? 2 : 3)
    return [...members].sort((a, b) => doet(a) - doet(b) || naamVan(a).localeCompare(naamVan(b), 'nl'))
  }, [members])
  const q = zoek.trim().toLowerCase()
  const toon = q ? lijst.filter((m) => `${m.name ?? ''} ${m.email} ${functieZin(m.functies, m.functieTeams, teams).tekst}`.toLowerCase().includes(q)) : lijst
  const toonWachtend = q ? wachtend.filter((w) => `${w.naam} ${functieZin(w.functies, w.teams, teams).tekst}`.toLowerCase().includes(q)) : wachtend
  return (
    <div className="ct">
      <Toevoegen />
      {members.length + wachtend.length > 7 && (
        <label className="ct-zoek">
          <Search size={18} aria-hidden />
          <input type="search" placeholder="Zoek op naam of ploeg" aria-label="Zoek op naam of ploeg" value={zoek} onChange={(e) => setZoek(e.target.value)} />
        </label>
      )}
      <ul className="ct-lijst">
        {!q && <Persoon m={ik} players={[]} teams={teams} />}
        {toon.map((m) => (
          <Persoon key={m.id} m={m} players={players} teams={teams} />
        ))}
      </ul>
      {toonWachtend.length > 0 && (
        <section>
          <h2>Nog zonder login</h2>
          <ul className="ct-lijst">
            {toonWachtend.map((w) => (
              <li key={w.id} className="ct-persoon">
                <Link href={`/club/leden?lid=${w.id}`} className="ct-kop">
                  <span>
                    <b>{w.naam}</b>
                    <small>{functieZin(w.functies, w.teams, teams).tekst}</small>
                  </span>
                  <ChevronRight size={20} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {q && !toon.length && !toonWachtend.length && <p className="empty">Niemand gevonden.</p>}
    </div>
  )
}
