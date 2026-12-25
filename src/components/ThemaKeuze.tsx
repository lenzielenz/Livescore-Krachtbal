'use client'

import { Moon, Sun, SunMoon } from 'lucide-react'
import { useSyncExternalStore } from 'react'

import { BALK, isLicht, isThema, THEMA_SLEUTEL, type Thema } from '@/lib/thema'

import './thema-keuze.css'

const KEUZES = [
  { thema: 'donker', naam: 'Donker', Icoon: Moon },
  { thema: 'licht', naam: 'Licht', Icoon: Sun },
  { thema: 'auto', naam: 'Auto', Icoon: SunMoon },
] as const

const luisteraars = new Set<() => void>()

function abonneer(f: () => void) {
  luisteraars.add(f)
  return () => void luisteraars.delete(f)
}

function lees(): Thema {
  const t = document.documentElement.dataset.thema
  return isThema(t) ? t : 'donker'
}

function kies(thema: Thema) {
  const html = document.documentElement
  if (thema === 'donker') delete html.dataset.thema
  else html.dataset.thema = thema
  try {
    if (thema === 'donker') localStorage.removeItem(THEMA_SLEUTEL)
    else localStorage.setItem(THEMA_SLEUTEL, thema)
  } catch {
    // Privévenster of geblokkeerde opslag: de keuze geldt dan tot je herlaadt.
  }
  const licht = isLicht(thema, matchMedia('(prefers-color-scheme: light)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', licht ? BALK.licht : BALK.donker)
  luisteraars.forEach((f) => f())
}

/** Donker, licht of automatisch (volgt het toestel). Staat in het accountmenu en in het menu "Meer". */
export function ThemaKeuze() {
  const nu = useSyncExternalStore(abonneer, lees, () => 'donker' as Thema)
  return (
    <div className="thk" role="group" aria-label="Thema">
      {KEUZES.map(({ thema, naam, Icoon }) => (
        <button key={thema} type="button" aria-pressed={nu === thema} title={thema === 'auto' ? 'Volgt je toestel' : undefined} onClick={() => kies(thema)}>
          <Icoon size={17} aria-hidden /> {naam}
        </button>
      ))}
    </div>
  )
}
