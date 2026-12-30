'use client'

import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import Ic from '@/components/Ic'
import { MeldingTekst } from '@/components/MeldingTekst'
import { dateStrBE, formatDateBE, formatTimeBE } from '@/lib/datetime'
import './meldingen.css'

type Melding = { id: number; titel: string; tekst?: string | null; url?: string | null; gelezen: boolean; op: string }

const wanneer = (op: string) => (dateStrBE(new Date(op)) === dateStrBE() ? formatTimeBE(op) : formatDateBE(op, { day: 'numeric', month: 'short' }))

// Je meldingen: wat nieuw is bovenaan, de rest eronder. Openen telt als gelezen (de 🔔 telt dan weer vanaf nul).
export function MeldingenLijst() {
  const [lijst, setLijst] = useState<Melding[] | null>(null)

  useEffect(() => {
    fetch('/api/meldingen', { credentials: 'include' })
      .then((r) => r.json())
      .then((d: { meldingen?: Melding[] }) => {
        setLijst(d.meldingen ?? [])
        if ((d.meldingen ?? []).some((m) => !m.gelezen)) {
          void fetch('/api/meldingen', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ gelezen: 'alle' }),
          })
          try {
            sessionStorage.removeItem('kb-meldingen-telling')
          } catch {
            /* geen opslag */
          }
        }
      })
      .catch(() => setLijst([]))
  }, [])

  if (!lijst) return <p className="empty">Laden…</p>
  if (lijst.length === 0) return <p className="empty">Nog geen meldingen</p>
  const nieuw = lijst.filter((m) => !m.gelezen)
  const rest = lijst.filter((m) => m.gelezen)
  const rij = (m: Melding) => {
    const inhoud = (
      <>
        <span className="ml-in">
          <span className="ml-kop">
            <strong>
              <Ic>{m.titel}</Ic>
            </strong>
            <time dateTime={m.op}>{wanneer(m.op)}</time>
          </span>
          <MeldingTekst tekst={m.tekst} />
        </span>
        {m.url && <ChevronRight size={18} aria-hidden />}
      </>
    )
    return <li key={m.id}>{m.url ? <Link href={m.url}>{inhoud}</Link> : <div>{inhoud}</div>}</li>
  }
  return (
    <div className="ml">
      {nieuw.length > 0 && (
        <section>
          <h2>Nieuw</h2>
          <ul>{nieuw.map(rij)}</ul>
        </section>
      )}
      {rest.length > 0 && (
        <section>
          {nieuw.length > 0 && <h2>Eerder</h2>}
          <ul>{rest.map(rij)}</ul>
        </section>
      )}
    </div>
  )
}
