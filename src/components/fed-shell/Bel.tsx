'use client'

import { Bell } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import Ic from '@/components/Ic'
import { MeldingTekst } from '@/components/MeldingTekst'
import { formatDateBE } from '@/lib/datetime'
import './bel.css'

type Melding = { id: number; titel: string; tekst?: string | null; url?: string | null; gelezen: boolean; op: string }

const ELKE_MS = 60_000

/** "nu", "5 min", "3 u", anders de datum. */
function geleden(op: string, nu: number): string {
  const min = Math.floor((nu - new Date(op).getTime()) / 60_000)
  if (min < 1) return 'nu'
  if (min < 60) return `${min} min`
  if (min < 24 * 60) return `${Math.floor(min / 60)} u`
  return formatDateBE(op, { day: 'numeric', month: 'short' })
}

/**
 * 🔔 De bel: de teller ververst elke minuut zolang het scherm in beeld is, en meteen als je terugkomt.
 * Tik en je leest het laatste nieuws zonder de pagina te verlaten; openen telt als gelezen.
 */
export function Bel() {
  const pad = usePathname()
  const vak = useRef<HTMLDivElement>(null)
  const [n, setN] = useState(0)
  const [lijst, setLijst] = useState<Melding[] | null>(null)
  const [open, setOpen] = useState(false)
  const [nu, setNu] = useState(0)

  const tel = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    fetch('/api/meldingen?telling=1', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ongelezen?: number } | null) => d && setN(d.ongelezen ?? 0))
      .catch(() => {})
  }, [])
  useEffect(() => {
    tel()
    const t = setInterval(tel, ELKE_MS)
    document.addEventListener('visibilitychange', tel)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', tel)
    }
  }, [tel])

  const [vorigPad, setVorigPad] = useState(pad)
  if (vorigPad !== pad) {
    setVorigPad(pad)
    setOpen(false)
  }
  useEffect(() => {
    if (!open) return
    const weg = (e: PointerEvent) => !vak.current?.contains(e.target as Node) && setOpen(false)
    const toets = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', weg)
    document.addEventListener('keydown', toets)
    return () => {
      document.removeEventListener('pointerdown', weg)
      document.removeEventListener('keydown', toets)
    }
  }, [open])

  const wissel = async () => {
    if (open) return setOpen(false)
    setOpen(true)
    setNu(Date.now())
    try {
      const res = await fetch('/api/meldingen', { credentials: 'include' })
      if (!res.ok) throw new Error()
      const d = (await res.json()) as { meldingen?: Melding[] }
      // Enkel wat hier echt te zien is, telt als gelezen.
      const getoond = (d.meldingen ?? []).slice(0, 12)
      setLijst(getoond)
      const nieuw = getoond.filter((m) => !m.gelezen).map((m) => m.id)
      if (nieuw.length) {
        await fetch('/api/meldingen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ gelezen: nieuw }) })
        tel()
      }
    } catch {
      setLijst((l) => l ?? [])
    }
  }

  return (
    <div ref={vak} className="fs-belvak">
      <button type="button" className="fs-icoonknop fs-bel" aria-expanded={open} aria-label={n ? `${n} nieuwe meldingen` : 'Meldingen'} title="Meldingen" onClick={() => void wissel()}>
        <Bell className="fs-icon" aria-hidden />
        {n > 0 && <span className="fs-bel-n">{n > 9 ? '9+' : n}</span>}
      </button>
      {open && (
        <div className="fs-belmenu" role="region" aria-label="Meldingen">
          {!lijst ? (
            <p>Laden…</p>
          ) : !lijst.length ? (
            <p>Geen meldingen</p>
          ) : (
            <ul>
              {lijst.map((m) => {
                const inhoud = (
                  <>
                    <span className="kop">
                      <strong><Ic>{m.titel}</Ic></strong>
                      <small>{geleden(m.op, nu)}</small>
                    </span>
                    <MeldingTekst tekst={m.tekst} max={4} />
                  </>
                )
                return (
                  <li key={m.id} className={m.gelezen ? '' : 'nieuw'}>
                    {m.url ? <Link href={m.url} onClick={() => setOpen(false)}>{inhoud}</Link> : <div>{inhoud}</div>}
                  </li>
                )
              })}
            </ul>
          )}
          <Link href="/meldingen" className="alles">Alle meldingen</Link>
        </div>
      )}
    </div>
  )
}
