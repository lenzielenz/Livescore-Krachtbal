'use client'

import { ChartColumn, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { perGroep, type ReeksOptie } from '@/lib/reeks-groepen'

const kort = (s: string) => `${s.slice(2, 4)}–${s.slice(7)}`

// Boven de stand: één blok met de reeks die je ziet. Een tik opent alle reeksen als tegels, zoals het
// Meer-menu (zelfde klassen, site-header.css), met die van je eigen club bovenaan. ‹ › bladert.
export function ReeksKiezer({
  reeks,
  opties,
  eigen,
  seizoen,
  seizoenen,
}: {
  reeks: string
  opties: ReeksOptie[]
  /** De reeksen waarin je eigen club speelt. */
  eigen: ReeksOptie[]
  seizoen: string
  seizoenen: string[]
}) {
  const [open, setOpen] = useState(false)
  const sluit = () => setOpen(false)
  useEffect(() => {
    if (!open) return
    const toets = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', toets)
    return () => window.removeEventListener('keydown', toets)
  }, [open])

  const naar = (r: string, s = seizoen) => `/rangschikking?reeks=${r}${s !== seizoenen[0] ? `&seizoen=${s}` : ''}`
  const i = opties.findIndex((o) => o.value === reeks)
  const groepen = [...(eigen.length ? [{ key: 'eigen', titel: 'Jouw club', reeksen: eigen }] : []), ...perGroep(opties)]

  const blader = (o: ReeksOptie | undefined, Icoon: typeof ChevronLeft, naam: string) =>
    o ? (
      <Link href={naar(o.value)} className="stnd-blader" aria-label={`${naam}: ${o.label}`}>
        <Icoon size={22} aria-hidden />
      </Link>
    ) : (
      <span className="stnd-blader uit" aria-hidden>
        <Icoon size={22} />
      </span>
    )

  return (
    <div className="stnd-kiezer">
      {blader(opties[i - 1], ChevronLeft, 'Vorige reeks')}
      <button type="button" className="stnd-reeks" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChartColumn size={22} aria-hidden />
        <span>
          {opties[i]?.label ?? reeks}
          <small>Rangschikking {kort(seizoen)}</small>
        </span>
        <ChevronDown size={20} aria-hidden />
      </button>
      {blader(i >= 0 ? opties[i + 1] : undefined, ChevronRight, 'Volgende reeks')}

      {open && (
        <>
          <div className="stnd-scherm" onClick={sluit} />
          <div className="stnd-paneel">
            {groepen.map((g) => (
              <div key={g.key} className="sh-more-group">
                <div className="sh-more-grouphead">{g.titel}</div>
                <div className="sh-tegels">
                  {g.reeksen.map((o) => (
                    <Link key={o.value} href={naar(o.value)} prefetch={false} className="sh-tegel" aria-current={o.value === reeks ? 'page' : undefined} onClick={sluit}>
                      <span>{o.label}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {seizoenen.length > 1 && (
              <div className="sh-more-group">
                <div className="sh-more-grouphead">Seizoen</div>
                <div className="stnd-seg">
                  {seizoenen.slice(0, 4).map((s) => (
                    <Link key={s} href={naar(reeks, s)} prefetch={false} aria-current={s === seizoen ? 'page' : undefined} onClick={sluit}>
                      {kort(s)}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
