'use client'

import { ArrowLeft, X } from 'lucide-react'
import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react'

import '@/app/(frontend)/scorekeeper/[id]/ploegbladen.css'

export function Blad({ titel, ploeg, kleur, onDicht, terug, children }: { titel: string; ploeg?: string; kleur?: string; onDicht?: () => void; terug?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="pb"
      style={{ '--pb': kleur ?? 'var(--accent)' } as CSSProperties}
      aria-label={ploeg ? `${titel} (${ploeg})` : titel}
      onCancel={(e) => {
        e.preventDefault()
        ;(terug ?? onDicht)?.()
      }}
      onClick={(e) => e.target === ref.current && onDicht?.()}
    >
      <div className="pb-in">
        <header>
          {terug && (
            <button type="button" className="pb-rond" aria-label="Terug" onClick={terug}>
              <ArrowLeft size={22} aria-hidden />
            </button>
          )}
          <h2>
            {titel}
            {ploeg && <small>{ploeg}</small>}
          </h2>
          {onDicht && (
            <button type="button" className="pb-rond" aria-label="Sluiten" onClick={onDicht}>
              <X size={22} aria-hidden />
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  )
}
