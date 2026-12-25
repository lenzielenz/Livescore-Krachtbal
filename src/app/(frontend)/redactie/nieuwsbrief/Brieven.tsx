'use client'

import { Copy, MailWarning, Plus, Search, Send, Users, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'

import { FedDialoog } from '@/components/fed-shell/FedDialoog'
import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import type { AbonneeRij, BriefRij } from '@/lib/nieuwsbrief-server'
import { post } from '@/lib/post'

type Lijst = { van: string; naam: string; rijen: AbonneeRij[] }

export function Brieven({ brieven, lijsten, mail }: { brieven: BriefRij[]; lijsten: Lijst[]; mail: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const sluit = useCallback(() => setOpen(null), [])
  const nieuw = async (van: string) => {
    setBezig(true)
    try {
      const r = await post<{ brief: { id: number } }>('/api/redactie/nieuwsbrief', { actie: 'maak', van })
      router.push(`/redactie/nieuwsbrief/${r.brief.id}`)
    } catch (err) {
      toast('error', (err as Error).message)
      setBezig(false)
    }
  }
  const lijst = lijsten.find((l) => l.van === open)
  return (
    <>
      <div className="db-kop">
        <h1 className="page-title">Nieuwsbrief</h1>
        <div>
          {lijsten.map((l) => (
            <button key={l.van} type="button" className="db-knop aan" disabled={bezig} onClick={() => void nieuw(l.van)}>
              <Plus size={18} aria-hidden />
              {lijsten.length > 1 ? l.naam : 'Nieuw'}
            </button>
          ))}
        </div>
      </div>
      {!mail && <GeenMail />}
      <div className="rd-tellers">
        {lijsten.map((l) => (
          <button key={l.van} type="button" onClick={() => setOpen(l.van)}>
            <Users size={22} aria-hidden />
            <b>{l.rijen.length}</b>
            {lijsten.length > 1 ? `lezers · ${l.naam.toLowerCase()}` : 'lezers'}
          </button>
        ))}
        <button type="button" onClick={() => void navigator.clipboard.writeText(`${location.origin}/nieuwsbrief`).then(() => toast('success', 'Link gekopieerd'), () => toast('error', `${location.origin}/nieuwsbrief`))}>
          <Copy size={20} aria-hidden />
          Inschrijflink
        </button>
      </div>
      <div className="rd-lijst">
        {brieven.map((b) => (
          <Link key={b.id} href={b.status === 'concept' || b.status === 'bezig' ? `/redactie/nieuwsbrief/${b.id}` : `/nieuwsbrief/${b.id}`}>
            <i aria-hidden>
              <Send size={20} />
            </i>
            <span>
              {b.onderwerp}
              <small>{[lijsten.length > 1 && (b.vanClub ? b.van : 'Federatie'), b.op && formatDateBE(b.op, { day: 'numeric', month: 'short', year: 'numeric' }), b.status !== 'concept' && (b.aantal ? `${b.aantal} mails` : 'online')].filter(Boolean).join(' · ')}</small>
            </span>
            {b.status !== 'klaar' && <em className={b.status}>{b.status === 'bezig' ? 'Onderbroken' : 'Concept'}</em>}
          </Link>
        ))}
      </div>
      {!brieven.length && <p className="empty">Nog geen nieuwsbrief.</p>}
      {lijst && <Lezers key={lijst.van} l={lijst} sluit={sluit} />}
    </>
  )
}

export function GeenMail() {
  return (
    <p className="rd-let">
      <MailWarning size={20} aria-hidden />
      Mail is nog niet gekoppeld. Je kan de nieuwsbrief al online zetten.
    </p>
  )
}

function Lezers({ l, sluit }: { l: Lijst; sluit: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [tekst, setTekst] = useState<string | null>(null)
  const [ja, setJa] = useState(false)
  const [bezig, setBezig] = useState(false)
  const doe = async (b: object, klaar: (r: { nieuw: number }) => string) => {
    setBezig(true)
    try {
      toast('success', klaar(await post<{ ok: true; nieuw: number }>('/api/redactie/abonnees', { van: l.van, ...b })))
      setTekst(null)
      router.refresh()
    } catch (err) {
      toast('error', (err as Error).message)
    } finally {
      setBezig(false)
    }
  }
  const zien = l.rijen.filter((r) => r.email.includes(q.trim().toLowerCase()))
  return (
    <FedDialoog titel={`${l.rijen.length} lezers`} onClose={sluit}>
      {tekst == null ? (
        <div className="inf-bewerk">
          <label className="doc-zoek" style={{ display: 'flex' }}>
            <Search size={18} aria-hidden />
            <input type="search" placeholder="Zoeken" aria-label="Zoeken" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <ul className="rd-lezers">
            {zien.slice(0, 200).map((r) => (
              <li key={r.id}>
                {r.email}
                <button type="button" disabled={bezig} aria-label={`${r.email} uitschrijven`} onClick={() => void doe({ actie: 'weg', id: r.id }, () => 'Uitgeschreven')}>
                  <X size={17} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <div className="inf-voet">
            <span className="rek" />
            <button type="button" className="db-knop aan" onClick={() => setTekst('')}>
              <Plus size={18} aria-hidden />
              Adressen
            </button>
          </div>
        </div>
      ) : (
        <form
          className="inf-bewerk"
          onSubmit={(e) => {
            e.preventDefault()
            void doe({ actie: 'erbij', tekst, zelfGevraagd: ja }, (r) => `${r.nieuw} toegevoegd`)
          }}
        >
          <label>
            Plak de adressen
            <textarea style={{ minHeight: 170 }} value={tekst} onChange={(e) => setTekst(e.target.value)} />
          </label>
          <label className="rd-ja">
            <input type="checkbox" checked={ja} onChange={(e) => setJa(e.target.checked)} />
            Deze mensen vroegen de nieuwsbrief zelf
          </label>
          <div className="inf-voet">
            <span className="rek" />
            <button type="submit" className="db-knop aan" disabled={bezig || !ja || !tekst.trim()}>
              Toevoegen
            </button>
          </div>
        </form>
      )}
    </FedDialoog>
  )
}
