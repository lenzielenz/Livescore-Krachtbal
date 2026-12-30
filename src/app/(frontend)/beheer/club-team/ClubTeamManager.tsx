'use client'

import { Check, ChevronDown, ChevronRight, Search, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { FunctieKeuze } from '@/components/FunctieKeuze'
import { Herstellink } from '@/components/Herstellink'
import { RechtenKeuze } from '@/components/RechtenKeuze'
import { toast } from '@/components/Toaster'
import { type ClubRecht, rechtenZin } from '@/lib/club-rechten'
import { functieZin, type PloegKeuze } from '@/lib/functie-zin'
import { post } from '@/lib/post'

import './club-team.css'

export type PlayerOption = { id: number; name: string; shirtNumber: number | null; /** Hangt er een account aan? */ login: boolean }
export type Member = {
  id: number
  name: string | null
  email: string
  /** Null: jezelf. Je eigen rechten en account wijzig je hier niet. */
  rechten: ClubRecht[] | null
  /** Kan je hem een bericht sturen? */
  bereikbaar: boolean
  playerId: number | null
  functies: string[]
  functieTeams: number[]
}
export type TeamOption = PloegKeuze

const API = '/api/club/team'
const naamVan = (m: Member) => m.name || m.email.split('@')[0]!

/** Eén persoon: dichtgeklapt zie je wat hij doet, open wijzig je het. Elke tik bewaart zichzelf. */
function Persoon({ m, players, teams, kan }: { m: Member; players: PlayerOption[]; teams: TeamOption[]; kan: ClubRecht[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [functies, setFuncties] = useState(m.functies)
  const [ploegen, setPloegen] = useState(m.functieTeams)
  const [rechten, setRechten] = useState(m.rechten)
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
    if (!window.confirm(`${naamVan(m)} uit de club halen? De rechten, de functies en de koppeling met zijn fiche vervallen. Het account zelf blijft bestaan.`)) return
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
  const doet = [rechten ? rechtenZin(rechten) : 'Beheerder', zin.tekst].filter(Boolean).join(' · ')
  return (
    <li className="ct-persoon">
      <button type="button" className="ct-kop" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <b>{m.rechten == null ? 'Jij' : naamVan(m)}</b>
          <small className={zin.mist ? 'mist' : ''}>
            {doet || 'Lid'}
            {zin.mist && ' · kies nog een ploeg'}
          </small>
        </span>
        <ChevronDown size={20} aria-hidden />
      </button>
      {open && (
        <div className="ct-binnen">
          {rechten && (
            <>
              <h3>Rechten</h3>
              <RechtenKeuze
                voor={naamVan(m)}
                aan={rechten}
                kan={kan}
                bezig={bezig}
                onZet={(r, aan) => {
                  const vorig = rechten
                  const nieuw = aan ? [...rechten, r] : rechten.filter((x) => x !== r)
                  setRechten(nieuw)
                  void bewaar({ rechten: nieuw }, () => setRechten(vorig))
                }}
              />
            </>
          )}
          <h3>Functie</h3>
          <FunctieKeuze naam={naamVan(m)} functies={functies} ploegen={ploegen} teams={teams} bezig={bezig} onZet={zetFunctie} />
          {rechten && (
            <>
              {players.length > 0 && (
                <label className="ct-speler">
                  Zijn ledenfiche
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
                    <option value="">Geen</option>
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
                {m.bereikbaar && (
                  <Link className="ct-knop" href={`/berichten?aan=${m.id}`}>
                    Bericht
                  </Link>
                )}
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

export type Wachtend = { id: number; naam: string; functies: string[]; teams: number[]; rechten: ClubRecht[] }

export function ClubTeamManager({ members, players, teams, wachtend, ik, kan }: { members: Member[]; players: PlayerOption[]; teams: TeamOption[]; wachtend: Wachtend[]; ik: Member; /** Wat de club van de federatie kreeg. */ kan: ClubRecht[] }) {
  const [zoek, setZoek] = useState('')
  // Wie iets doet staat eerst; de volgorde blijft staan terwijl je wijzigt.
  const lijst = useMemo(() => {
    const doet = (m: Member) => (m.rechten?.length ? 0 : m.functies.some((f) => f !== 'speler' && f !== 'lid') ? 1 : 2)
    return [...members].sort((a, b) => doet(a) - doet(b) || naamVan(a).localeCompare(naamVan(b), 'nl'))
  }, [members])
  const q = zoek.trim().toLowerCase()
  const toon = q ? lijst.filter((m) => `${m.name ?? ''} ${m.email} ${functieZin(m.functies, m.functieTeams, teams).tekst}`.toLowerCase().includes(q)) : lijst
  // Wie nog geen login heeft, vind je ook: zijn rechten zet je op zijn fiche en gaan in zodra hij er een heeft.
  const zonder = useMemo<Wachtend[]>(() => {
    const al = new Set(wachtend.map((w) => w.id))
    return [...wachtend, ...players.filter((p) => !p.login && !al.has(p.id)).map((p) => ({ id: p.id, naam: p.name, functies: [], teams: [], rechten: [] }))]
  }, [players, wachtend])
  const toonWachtend = q ? zonder.filter((w) => w.naam.toLowerCase().includes(q)).slice(0, 12) : wachtend
  return (
    <div className="ct">
      <Toevoegen />
      {members.length + players.length > 7 && (
        <label className="ct-zoek">
          <Search size={18} aria-hidden />
          <input type="search" placeholder="Zoek een lid" aria-label="Zoek een lid op naam" value={zoek} onChange={(e) => setZoek(e.target.value)} />
        </label>
      )}
      <ul className="ct-lijst">
        {!q && <Persoon m={ik} players={[]} teams={teams} kan={kan} />}
        {toon.map((m) => (
          <Persoon key={m.id} m={m} players={players} teams={teams} kan={kan} />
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
                    <small>{[rechtenZin(w.rechten), functieZin(w.functies, w.teams, teams).tekst].filter(Boolean).join(' · ') || 'Lid'}</small>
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
