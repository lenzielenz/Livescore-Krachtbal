'use client'

import { ArrowLeftRight, CalendarClock, CircleSlash, Clock, Users } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'

import './aanpassen.css'

const ICOON = { dag: CalendarClock, later: Clock, verplaats: ArrowLeftRight, forfait: CircleSlash, ploegen: Users }
export type Onderdeel = { key: keyof typeof ICOON; label: string; /** Wacht op een antwoord: staat meteen open. */ wacht?: boolean } & ({ href: string } | { inhoud: ReactNode })

/** Alles wat er aan een wedstrijd te wijzigen valt, op één rij. Eén tik opent enkel dat stuk. */
export function Aanpassen({ onderdelen }: { onderdelen: Onderdeel[] }) {
  const [open, setOpen] = useState<string | null>(onderdelen.find((o) => o.wacht)?.key ?? null)
  if (!onderdelen.length) return null
  const nu = onderdelen.find((o) => o.key === open)
  return (
    <section className="ap" aria-label="Wedstrijd aanpassen">
      <div className="ap-rij">
        {onderdelen.map((o) => {
          const Icoon = ICOON[o.key]
          const binnen = <><Icoon size={19} aria-hidden /> {o.label}</>
          return 'href' in o ? (
            <Link key={o.key} href={o.href}>{binnen}</Link>
          ) : (
            <button key={o.key} type="button" aria-expanded={open === o.key} className={o.wacht ? 'wacht' : ''} onClick={() => setOpen(open === o.key ? null : o.key)}>{binnen}</button>
          )
        })}
      </div>
      {nu && 'inhoud' in nu && <div className="ap-vak" key={nu.key}>{nu.inhoud}</div>}
    </section>
  )
}
