'use client'

import { ChevronDown, Search, Send, UserPlus, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { RECHT_ICOON, RechtenKeuze } from '@/components/RechtenKeuze'
import { toast } from '@/components/Toaster'
import { CLUB_RECHTEN, type ClubRecht, clubZin, rechtenZin } from '@/lib/club-rechten'
import type { ClubMetRechten } from '@/lib/club-rechten-beheer'
import { post } from '@/lib/post'

const API = '/api/federatie/rechten'
const kaal = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** De bovenste trap: per club aantikken wat ze mag en wie ze beheert. Elke tik bewaart zichzelf. */
export function ClubRechten({ clubs }: { clubs: ClubMetRechten[] }) {
  const [uit, setUit] = useState<Record<number, ClubRecht[]>>(() => Object.fromEntries(clubs.map((c) => [c.id, c.uit])))
  const [zoek, setZoek] = useState('')
  const [zonder, setZonder] = useState(false)
  const [open, setOpen] = useState<number | 'alle' | null>(null)
  const [bezig, setBezig] = useState(false)

  const zet = async (club: number | 'alle', recht: ClubRecht, aan: boolean) => {
    const vorig = uit
    setUit((o) => Object.fromEntries(clubs.map((c) => [c.id, club !== 'alle' && club !== c.id ? o[c.id]! : aan ? o[c.id]!.filter((r) => r !== recht) : [...new Set([...o[c.id]!, recht])]])))
    setBezig(true)
    try {
      await post(API, { actie: 'recht', club, recht, aan })
    } catch (e) {
      setUit(vorig)
      toast('error', (e as Error).message)
    }
    setBezig(false)
  }

  const wacht = clubs.filter((c) => !c.beheerders.length && c.ploegen > 0).length
  const q = kaal(zoek.trim())
  const toon = clubs.filter((c) => (!zonder || (!c.beheerders.length && c.ploegen > 0)) && (!q || kaal(`${c.naam} ${c.beheerders.map((b) => b.naam).join(' ')}`).includes(q)))
  const overal = CLUB_RECHTEN.map((r) => r.key).filter((r) => clubs.every((c) => !uit[c.id]!.includes(r)))
  const soms = CLUB_RECHTEN.map((r) => r.key).filter((r) => !overal.includes(r) && clubs.some((c) => !uit[c.id]!.includes(r)))

  return (
    <div className="rc">
      <div className="rc-balk">
        <label className="rc-zoek">
          <Search size={18} aria-hidden />
          <input type="search" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek club" aria-label="Zoek een club" />
        </label>
        {wacht > 0 && (
          <button type="button" aria-pressed={zonder} onClick={() => setZonder(!zonder)}>
            Zonder beheerder <b>{wacht}</b>
          </button>
        )}
      </div>

      <ul className="rc-lijst">
        {!q && !zonder && (
          <li className="alle">
            <button type="button" className="rc-kop" aria-expanded={open === 'alle'} onClick={() => setOpen(open === 'alle' ? null : 'alle')}>
              <span>
                <b>Alle clubs samen</b>
                <small>{soms.length ? 'Verschilt per club' : clubZin(CLUB_RECHTEN.map((r) => r.key).filter((r) => !overal.includes(r)))}</small>
              </span>
              <ChevronDown size={20} aria-hidden />
            </button>
            {open === 'alle' && <RechtenKeuze voor="alle clubs" aan={overal} half={soms} bezig={bezig} onZet={(r, aan) => void zet('alle', r, aan)} />}
          </li>
        )}
        {toon.map((c) => {
          const isOpen = open === c.id
          return (
            <li key={c.id}>
              <button type="button" className="rc-kop" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.id)}>
                <span>
                  <b>{c.naam}</b>
                  {c.beheerders.length ? <small>{c.beheerders.map((b) => b.naam).join(', ')}</small> : <small className="mist">Kies een beheerder</small>}
                </span>
                <em>{clubZin(uit[c.id]!)}</em>
                <ChevronDown size={20} aria-hidden />
              </button>
              <div className="rc-rechten" role="group" aria-label={`Rechten van ${c.naam}`}>
                {CLUB_RECHTEN.map((r) => {
                  const Icoon = RECHT_ICOON[r.key]
                  const aan = !uit[c.id]!.includes(r.key)
                  return (
                    <button key={r.key} type="button" aria-pressed={aan} title={r.wat} disabled={bezig} onClick={() => void zet(c.id, r.key, !aan)}>
                      <Icoon size={18} aria-hidden />
                      {r.label}
                    </button>
                  )
                })}
              </div>
              {isOpen && (
                <div className="rc-binnen">
                  <div className="rc-tegels">
                    <RechtenKeuze voor={c.naam} aan={CLUB_RECHTEN.map((r) => r.key).filter((r) => !uit[c.id]!.includes(r))} bezig={bezig} onZet={(r, aan) => void zet(c.id, r, aan)} />
                  </div>
                  <Mensen club={c} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {!toon.length && <p className="empty">Geen club gevonden.</p>}
    </div>
  )
}

/** Wie beheert de club, en wie kreeg er iets van haar? */
function Mensen({ club }: { club: ClubMetRechten }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [naam, setNaam] = useState('')
  const [link, setLink] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const zoek = kaal(q.trim())
  const isMail = /^\S+@\S+\.\S+$/.test(q.trim())
  const gevonden = useMemo(() => (zoek.length < 2 ? [] : club.anderen.filter((u) => kaal(`${u.naam} ${u.email}`).includes(zoek)).slice(0, 5)), [club.anderen, zoek])

  const doe = async (werk: () => Promise<unknown>) => {
    setBezig(true)
    try {
      await werk()
      setQ('')
      setNaam('')
      router.refresh()
    } catch (e) {
      toast('error', (e as Error).message)
    }
    setBezig(false)
  }
  const zet = (user: number, aan: boolean) => doe(() => post(API, { actie: 'beheerder', club: club.id, user, aan }))
  const nodigUit = () => doe(async () => setLink((await post<{ link: string }>('/api/federatie/clubs', { actie: 'uitnodigen', clubId: club.id, email: q.trim(), naam })).link))
  const deel = async () => {
    try {
      if (navigator.share) await navigator.share({ title: `Beheer ${club.naam}`, url: link! })
      else {
        await navigator.clipboard.writeText(link!)
        toast('success', 'Link gekopieerd')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('error', 'Kopiëren lukte niet')
    }
  }

  return (
    <div className="rc-mensen">
      <h3>Beheerder</h3>
      {club.beheerders.length > 0 && (
        <div className="rc-chips">
          {club.beheerders.map((b) => (
            <button key={b.id} type="button" disabled={bezig} aria-label={`${b.naam} is geen beheerder meer`} onClick={() => window.confirm(`${b.naam} is dan geen beheerder meer van ${club.naam}.`) && void zet(b.id, false)}>
              {b.naam} <X size={15} aria-hidden />
            </button>
          ))}
        </div>
      )}
      <form
        className="rc-erbij"
        onSubmit={(e) => {
          e.preventDefault()
          if (isMail) void nodigUit()
        }}
      >
        <label className="rc-zoek">
          <UserPlus size={18} aria-hidden />
          <input value={q} autoComplete="off" autoCapitalize="none" placeholder="Naam of e-mailadres" aria-label={`Beheerder voor ${club.naam}: naam of e-mailadres`} onChange={(e) => setQ(e.target.value)} />
        </label>
        {isMail && !gevonden.length && (
          <>
            <input className="rc-naam" value={naam} required placeholder="Zijn naam" aria-label="Naam" onChange={(e) => setNaam(e.target.value)} />
            <button type="submit" className="hoofd" disabled={bezig}>Nodig uit</button>
          </>
        )}
      </form>
      {gevonden.length > 0 && (
        <ul className="rc-gevonden">
          {gevonden.map((u) => (
            <li key={u.id}>
              <button type="button" disabled={bezig} onClick={() => void zet(u.id, true)}>
                <b>{u.naam}</b>
                <small>{u.email}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {link && (
        <button type="button" className="rc-link hoofd" onClick={() => void deel()}>
          <Send size={18} aria-hidden /> Stuur de link door (24 uur geldig)
        </button>
      )}
      {club.leden.length > 0 && (
        <>
          <h3>Kregen rechten van de club</h3>
          <dl className="rc-leden">
            {club.leden.map((l) => (
              <div key={l.id}>
                <dt>{l.naam}</dt>
                <dd>{rechtenZin(l.rechten) || 'Niets'}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  )
}
