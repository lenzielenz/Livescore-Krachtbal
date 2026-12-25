'use client'

import { MessagesSquare } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'

const ELKE_MS = 60_000

/** 💬 naast de bel: hoeveel gesprekken iets nieuws hebben. Elke minuut, enkel als het scherm in beeld is; dat
 *  is meteen het teken dat je online bent. */
export function ChatKnop() {
  const pad = usePathname()
  const [n, setN] = useState(0)
  const klop = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    fetch('/api/berichten/hart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: '{}' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { ongelezen?: number } | null) => d && setN(d.ongelezen ?? 0))
      .catch(() => {})
  }, [])
  useEffect(() => {
    klop()
    const t = setInterval(klop, ELKE_MS)
    document.addEventListener('visibilitychange', klop)
    window.addEventListener('berichten-gelezen', klop)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', klop)
      window.removeEventListener('berichten-gelezen', klop)
    }
  }, [klop])
  return (
    <Link href="/berichten" className="fs-icoonknop fs-bel" aria-current={pad === '/berichten' ? 'page' : undefined} aria-label={n ? `Berichten, ${n} nieuw` : 'Berichten'} title="Berichten">
      <MessagesSquare className="fs-icon" aria-hidden />
      {n > 0 && <span className="fs-bel-n">{n > 9 ? '9+' : n}</span>}
    </Link>
  )
}
