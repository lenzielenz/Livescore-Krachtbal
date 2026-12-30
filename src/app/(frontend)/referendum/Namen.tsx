'use client'

import { Check, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { toast } from '@/components/Toaster'
import { post } from '@/lib/post'
import type { Competitie } from '@/lib/referendum'
import type { Naam } from '@/lib/referendum-server'

type Lijst = { competitie: Competitie; keuze: Naam[]; gekozen: { id: number; email: string }[] }
type Staat = { ronde: { seizoen: string; aantal: number; tot: string | null }; club: { id: number; naam: string }; lijsten: Lijst[] }

/** Een club geeft haar namen door. De federatie gebruikt hetzelfde scherm om het voor een club te doen (`club`). */
export function Namen({ club, klaar }: { club?: number; klaar?: () => void }) {
  const [staat, setStaat] = useState<Staat | null>(null)
  const [fout, setFout] = useState('')
  const laad = useCallback(async () => {
    const res = await fetch(`/api/referendum/namen${club ? `?club=${club}` : ''}`, { credentials: 'include' }).catch(() => null)
    const d = (await res?.json().catch(() => null)) as (Staat & { error?: string }) | null
    if (res?.ok && d) setStaat(d)
    else setFout(d?.error ?? 'Geen verbinding')
  }, [club])
  useEffect(() => void laad(), [laad])

  if (fout) return <p className="empty">{fout}</p>
  if (!staat) return <p className="empty">Laden…</p>
  return (
    <div className="rf-lijsten">
      {staat.lijsten.map((l) => (
        <Kaart key={l.competitie} lijst={l} aantal={staat.ronde.aantal} club={staat.club.id} bewaard={() => { void laad(); klaar?.() }} />
      ))}
    </div>
  )
}

function Kaart({ lijst, aantal, club, bewaard }: { lijst: Lijst; aantal: number; club: number; bewaard: () => void }) {
  const perId = new Map(lijst.keuze.map((n) => [n.id, n]))
  const [open, setOpen] = useState(!lijst.gekozen.length)
  const [gekozen, setGekozen] = useState(lijst.gekozen.filter((g) => perId.has(g.id)))
  const [zoek, setZoek] = useState('')
  const [bezig, setBezig] = useState(false)
  const titel = lijst.competitie === 'heren' ? 'Heren' : 'Dames'
  const vol = gekozen.length >= aantal
  const past = (n: Naam) => !gekozen.some((g) => g.id === n.id) && n.naam.toLowerCase().includes(zoek.trim().toLowerCase())
  const vast = lijst.keuze.filter((n) => n.vast && past(n))
  const ander = lijst.keuze.filter((n) => !n.vast && past(n))

  const geef = async () => {
    setBezig(true)
    try {
      await post('/api/referendum/namen', { club, competitie: lijst.competitie, spelers: gekozen })
      toast('success', `${titel}: doorgegeven`)
      setOpen(false)
      bewaard()
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBezig(false)
    }
  }

  if (!open) {
    return (
      <section className="rf-kaart">
        <h2>{titel} <small className="goed"><Check size={17} strokeWidth={3} aria-hidden /> Doorgegeven</small></h2>
        <ol className="rf-namen">{gekozen.map((g) => <li key={g.id}><strong>{perId.get(g.id)!.naam}</strong>{!g.email && !perId.get(g.id)!.app && <small className="let">Geen e-mail</small>}</li>)}</ol>
        <button type="button" className="rf-knop rf-sec" onClick={() => setOpen(true)}>Wijzigen</button>
      </section>
    )
  }

  const rij = (n: Naam) => (
    <li key={n.id}>
      <button type="button" disabled={vol} onClick={() => { setGekozen((g) => [...g, { id: n.id, email: n.email }]); setZoek('') }}>
        <span><strong>{n.naam}</strong><small>{[n.vast && n.gespeeld ? `${n.gespeeld} gespeeld` : n.ploeg, n.belofte && 'belofte'].filter(Boolean).join(' · ')}</small></span>
        <Plus size={20} aria-hidden />
      </button>
    </li>
  )
  return (
    <section className="rf-kaart">
      <h2>{titel} <small>{gekozen.length} van {aantal}</small></h2>
      {gekozen.length > 0 && <ol className="rf-plaatsen">
        {gekozen.map((g) => {
          const n = perId.get(g.id)!
          return (
            <li key={g.id}>
              <span><strong>{n.naam}</strong>{n.belofte && <small>belofte</small>}</span>
              <input type="email" inputMode="email" autoComplete="off" aria-label={`E-mail van ${n.naam}`} placeholder="E-mail" value={g.email} onChange={(e) => setGekozen((l) => l.map((x) => (x.id === g.id ? { ...x, email: e.target.value } : x)))} />
              <button type="button" aria-label={`${n.naam} weg`} onClick={() => setGekozen((l) => l.filter((x) => x.id !== g.id))}><X size={19} aria-hidden /></button>
            </li>
          )
        })}
      </ol>}
      {gekozen.length > 0 && <button type="button" className={`rf-knop${vol ? '' : ' rf-sec'}`} disabled={bezig} onClick={() => void geef()}>Geef {gekozen.length === 1 ? '1 naam' : `${gekozen.length} namen`} door</button>}
      {!vol && (
        <>
          {lijst.keuze.length > 12 && <input type="search" className="rf-zoek" placeholder="Zoek een speler" aria-label={`Zoek bij ${titel}`} value={zoek} onChange={(e) => setZoek(e.target.value)} />}
          <ul className="rf-kies">{vast.map(rij)}</ul>
          {ander.length > 0 && (
            <details className="rf-ander" open={zoek.trim() !== '' || !vast.length || undefined}>
              <summary>Andere ploegen <small>{ander.length}</small></summary>
              <ul className="rf-kies">{ander.map(rij)}</ul>
            </details>
          )}
          {!vast.length && !ander.length && <p className="rf-stil">{zoek ? 'Niemand gevonden' : 'Nog geen spelers in deze club'}</p>}
        </>
      )}
    </section>
  )
}
