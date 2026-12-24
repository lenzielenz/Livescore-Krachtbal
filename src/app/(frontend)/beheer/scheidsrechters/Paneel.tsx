'use client'

import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Het detailpaneel: op een pc een kolom rechts die blijft staan, op een gsm een blad van onderaan met
 * de lijst erachter. Escape en tikken naast het blad sluiten het.
 */
export function Paneel({ titel, sub, onSluit, children }: { titel: string; sub?: ReactNode; onSluit: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const sluit = useRef(onSluit)
  useEffect(() => {
    sluit.current = onSluit
  })
  useEffect(() => {
    const vorige = document.activeElement as HTMLElement | null
    const alsBlad = window.matchMedia('(max-width: 1099px)').matches
    ref.current?.focus({ preventScroll: true })
    const toets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sluit.current()
    }
    window.addEventListener('keydown', toets)
    const overflow = document.body.style.overflow
    if (alsBlad) document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', toets)
      document.body.style.overflow = overflow
      vorige?.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <>
      <div className="srp-waas" onClick={onSluit} aria-hidden />
      <aside ref={ref} className="srp-paneel" role="dialog" aria-label={titel} tabIndex={-1}>
        <header className="srp-paneel-kop">
          <div>
            <h2>{titel}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button type="button" className="srp-sluit" onClick={onSluit} aria-label="Sluiten">
            <X size={20} aria-hidden />
          </button>
        </header>
        <div className="srp-paneel-lijf">{children}</div>
      </aside>
    </>
  )
}
