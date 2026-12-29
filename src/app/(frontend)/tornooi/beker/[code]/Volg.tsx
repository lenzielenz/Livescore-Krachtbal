'use client'

import Ic from '@/components/Ic'
import { useCallback, useEffect, useRef, useState } from 'react'

// "Volg je ploeg": tik op een ploeg (of kies ze bovenaan) en haar weg door de bekerboom licht op;
// de rest van de boom dimt. De keuze staat in de URL (?volg=…), zodat een gedeelde link of een
// screenshot dezelfde weg toont.
export function Volg({
  ploegen,
  children,
  compact = false,
}: {
  ploegen: { key: string; naam: string }[]
  children: React.ReactNode
  compact?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [volg, setVolg] = useState<string>('')

  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('volg') ?? ''
    if (k) setVolg(k)
  }, [])

  // Klassen zetten op de rijen en kaarten van de gevolgde ploeg.
  useEffect(() => {
    const root = ref.current
    if (!root) return
    root.querySelectorAll('.volg, .mogelijk').forEach((el) => el.classList.remove('volg', 'mogelijk'))
    root.classList.toggle('bkb-volgt', !!volg)
    if (!volg) return
    root.querySelectorAll<HTMLElement>('[data-ploeg]').forEach((el) => {
      if (el.dataset.ploeg === volg) el.classList.add('volg')
    })
    root.querySelectorAll<HTMLElement>('[data-ploegen]').forEach((el) => {
      if ((el.dataset.ploegen ?? '').split(' ').includes(volg)) el.classList.add('volg')
    })
    // De weg vooruit: vakken waar de ploeg nog kan opduiken als ze blijft winnen.
    root.querySelectorAll<HTMLElement>('[data-mogelijk]').forEach((el) => {
      if ((el.dataset.mogelijk ?? '').split(' ').includes(volg) && !el.classList.contains('volg')) el.classList.add('mogelijk')
    })
  }, [volg])

  const kies = useCallback((k: string) => {
    setVolg(k)
    const url = new URL(window.location.href)
    if (k) url.searchParams.set('volg', k)
    else url.searchParams.delete('volg')
    window.history.replaceState(null, '', url)
  }, [])

  const klik = (e: React.MouseEvent) => {
    const rij = (e.target as HTMLElement).closest<HTMLElement>('[data-ploeg]')
    if (!rij?.dataset.ploeg) return
    e.preventDefault()
    e.stopPropagation()
    kies(volg === rij.dataset.ploeg ? '' : rij.dataset.ploeg)
  }

  return (
    <>
      {/* Schermvullend: geen keuzelijst (die zou in elke screenshot staan) — tik op een ploeg. */}
      {!compact && (
        <div className="bkb-volgbalk">
          <label>
            <span><Ic>⭐</Ic> Volg je ploeg</span>
            <select value={volg} onChange={(e) => kies(e.target.value)}>
              <option value="">— kies een ploeg —</option>
              {ploegen.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.naam}
                </option>
              ))}
            </select>
          </label>
          {volg && (
            <button type="button" onClick={() => kies('')} className="bkb-volg-wis">
              ✕
            </button>
          )}
        </div>
      )}
      <div ref={ref} onClickCapture={klik} className="bkb-volg-root">
        {children}
      </div>
    </>
  )
}
