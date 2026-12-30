'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import Ic from '@/components/Ic'
import { KrachtbalIcon } from '@/components/KrachtbalIcon'
import { Merk } from '@/components/Merk'

import './nieuw-dit-jaar.css'

const SLEUTEL = 'kb-nieuw-2027'

/** Wat er nieuw is, elk als deur naar de plek zelf. Eén keer: na een tik of een kruisje komt het niet meer terug. */
export function NieuwDitJaar({ ingelogd, wedstrijd, altijd }: { ingelogd: boolean; wedstrijd: number | null; altijd: boolean }) {
  const [toon, setToon] = useState(false)
  useEffect(() => {
    try {
      setToon(altijd || !localStorage.getItem(SLEUTEL))
    } catch {
      setToon(true)
    }
  }, [altijd])
  if (!toon) return null
  const gezien = () => {
    try {
      localStorage.setItem(SLEUTEL, '1')
    } catch {
      /* dan zien ze het nog eens */
    }
  }
  const tegels: [string, string, string][] = [
    ...(wedstrijd ? [['💬', 'Juich mee', `/match/${wedstrijd}`] as [string, string, string]] : []),
    ['🏆', 'Reis door de erelijst', '/erelijst'],
    ['📊', 'De rangschikking', '/rangschikking'],
    ['🔮', 'De pronostiek', '/pronostiek'],
    ...(ingelogd ? [['✉', 'Berichten', '/berichten'] as [string, string, string]] : []),
  ]
  return (
    <section className="nd" aria-label="Nieuw in 2027">
      <KrachtbalIcon kleur="geel" size={190} className="nd-bal" naam="" />
      <button type="button" className="nd-sluit" onClick={() => { gezien(); setToon(false) }} aria-label="Sluit"><Ic>✕</Ic></button>
      <p>Nieuw jaar, nieuwe site</p>
      <h2><Merk /></h2>
      <nav>{tegels.slice(0, 4).map(([icoon, naam, href]) => <Link key={href} href={href} onClick={gezien}><Ic>{icoon}</Ic><span>{naam}</span></Link>)}</nav>
    </section>
  )
}
