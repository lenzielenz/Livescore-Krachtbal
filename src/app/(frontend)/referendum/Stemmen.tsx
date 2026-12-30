'use client'

import { CalendarClock, Check, Lock, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import type { StemStaat } from '@/app/api/referendum/stem/route'
import { toast } from '@/components/Toaster'
import { formatDateBE } from '@/lib/datetime'
import { post } from '@/lib/post'
import { PUNTEN } from '@/lib/referendum'

type Keuze = Partial<Record<number, number>>
const STAPPEN = ['Kiezen', 'Nakijken', 'Ingediend']
const ELDERS: Record<string, string> = {
  geen: 'Er loopt nu geen stemronde.',
  straks: 'De clubs geven nu hun spelers door. Daarna start het stemmen.',
  niet: 'Je staat niet op de lijst van deze stemronde.',
  voorbij: 'Stemmen is voorbij.',
}

function Stappen({ nu }: { nu: number }) {
  return (
    <ol className="rf-stappen">
      {STAPPEN.map((s, i) => (
        <li key={s} className={i < nu ? 'klaar' : i === nu ? 'nu' : ''} aria-current={i === nu ? 'step' : undefined}><b>{i < nu ? <Check size={16} strokeWidth={3} aria-hidden /> : i + 1}</b>{s}</li>
      ))}
    </ol>
  )
}

/** Stemmen in drie schermen: kiezen, nakijken, ingediend. `token` is de persoonlijke link; zonder telt de login. */
export function Stemmen({ token }: { token?: string }) {
  const [staat, setStaat] = useState<StemStaat | null>(null)
  const [keuze, setKeuze] = useState<Keuze>({})
  const [plek, setPlek] = useState<number>(5)
  const [nakijken, setNakijken] = useState(false)
  const [bezig, setBezig] = useState(false)

  useEffect(() => {
    post<StemStaat>('/api/referendum/stem', { actie: 'open', token }).then(setStaat, (e: Error) => toast('error', e.message))
  }, [token])
  // Met accolades: nieuwe browsers geven hier een Promise terug, en die is geen opruimfunctie.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [nakijken, staat?.stand])

  if (!staat) return <p className="empty">Laden…</p>
  if (staat.stand === 'gestemd') {
    return (
      <div className="rf-stem">
        <Stappen nu={3} />
        <section className="rf-weg" role="status">
          <span className="rf-weg-ring"><Check size={54} strokeWidth={3} aria-hidden /></span>
          <h2>Je stem is ingediend</h2>
          <p>{staat.naam}, {formatDateBE(staat.op, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
          <ul>
            <li><Lock size={18} aria-hidden /> Ze ligt vast. Wijzigen kan niet meer.</li>
            <li><Check size={18} aria-hidden /> Je hoeft niets meer te doen.</li>
          </ul>
        </section>
      </div>
    )
  }
  if (staat.stand !== 'stemmen') {
    return (
      <div className="rf-kaart rf-elders">
        <p>{staat.stand === 'inloggen' ? 'Open de link in je bericht, of log in.' : ELDERS[staat.stand]}</p>
        {staat.stand === 'inloggen' ? <Link href="/inloggen" className="rf-knop">Inloggen</Link> : <Link href="/erelijst" className="rf-knop rf-sec">Vorige winnaars</Link>}
      </div>
    )
  }

  const wie = new Map(staat.clubs.flatMap((c) => c.spelers.map((s) => [s.id, { ...s, club: c.naam }] as const)))
  const puntenVan = new Map(PUNTEN.flatMap((p) => (keuze[p] ? [[keuze[p]!, p] as const] : [])))
  const over = PUNTEN.filter((p) => !keuze[p])
  const kies = (id: number) => {
    const had = puntenVan.get(id)
    const nieuw: Keuze = { ...keuze }
    if (had) {
      // Nog eens tikken haalt hem weg; zijn plaats staat dan weer klaar.
      delete nieuw[had]
      setPlek(had)
    } else {
      nieuw[plek] = id
      setPlek(PUNTEN.find((p) => !nieuw[p]) ?? plek)
    }
    setKeuze(nieuw)
  }
  const dienIn = async () => {
    setBezig(true)
    try {
      const r = await post<{ op: string }>('/api/referendum/stem', { actie: 'indienen', token, regels: PUNTEN.map((p) => ({ speler: keuze[p], punten: p })) })
      setKeuze({})
      setStaat({ stand: 'gestemd', seizoen: staat.seizoen, prijs: staat.prijs, naam: staat.naam, op: r.op })
    } catch (e) {
      toast('error', (e as Error).message)
    } finally {
      setBezig(false)
    }
  }

  if (nakijken) {
    return (
      <div className="rf-stem">
        <Stappen nu={1} />
        <ol className="rf-briefje">
          {PUNTEN.map((p) => (
            <li key={p}><b>{p}</b><span><strong>{wie.get(keuze[p]!)?.naam}</strong><small>{wie.get(keuze[p]!)?.club}</small></span></li>
          ))}
        </ol>
        <p className="rf-let" role="alert"><Lock size={20} aria-hidden /> Nog niet ingediend. Na het indienen kan je niets meer wijzigen.</p>
        <div className="rf-onder">
          <button type="button" className="rf-knop rf-sec" disabled={bezig} onClick={() => setNakijken(false)}>Terug</button>
          <button type="button" className="rf-knop" disabled={bezig} onClick={() => void dienIn()}>{bezig ? 'Bezig…' : 'Definitief indienen'}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="rf-stem">
      <Stappen nu={0} />
      <div className="rf-wie"><strong>{staat.naam}</strong>{staat.tot && <span><CalendarClock size={17} aria-hidden /> t.e.m. {staat.tot}</span>}</div>
      <div className="rf-vijf" role="group" aria-label="Jouw vijf">
        {PUNTEN.map((p) => {
          const s = keuze[p] ? wie.get(keuze[p]!) : null
          return (
            <button key={p} type="button" className={s ? 'vol' : ''} aria-pressed={plek === p} aria-label={`${p} ${p > 1 ? 'punten' : 'punt'}: ${s?.naam ?? 'nog te kiezen'}`} onClick={() => setPlek(p)}>
              <b>{p}</b><span>{s ? s.naam : p > 1 ? 'punten' : 'punt'}</span>
            </button>
          )
        })}
      </div>
      <div className="rf-clubs">
        {staat.clubs.map((c) => (
          <section key={c.id}>
            <h3>{c.naam}</h3>
            {c.spelers.map((s) => {
              const p = puntenVan.get(s.id)
              return (
                <button key={s.id} type="button" aria-pressed={Boolean(p)} onClick={() => kies(s.id)}>
                  <span>{s.naam}{s.belofte && <small>belofte</small>}</span>
                  {p && <b>{p}</b>}
                </button>
              )
            })}
          </section>
        ))}
      </div>
      <div className="rf-onder">
        {puntenVan.size > 0 && <button type="button" className="rf-knop rf-sec" aria-label="Opnieuw beginnen" onClick={() => { setKeuze({}); setPlek(5) }}><RotateCcw size={18} aria-hidden /></button>}
        <button type="button" className="rf-knop" disabled={over.length > 0} onClick={() => setNakijken(true)}>{over.length ? `Nog ${over.length} te kiezen` : 'Kijk je stem na'}</button>
      </div>
    </div>
  )
}
