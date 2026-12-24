'use client'

import { UserPlus } from 'lucide-react'
import { useState } from 'react'

import { ScheidsrechterDialoog } from '@/components/fed-shell/SnelMenu'

/** "Scheidsrechter toevoegen" op het toewijsscherm: zelfde dialoog als in "Snel doen". */
export function ScheidsrechterKnop() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="fs-knop fs-knop-primair" aria-label="Scheidsrechter toevoegen" onClick={() => setOpen(true)}>
        <UserPlus className="fs-icon" aria-hidden /> <span className="sr-knop-tekst">Toevoegen</span>
      </button>
      {open && <ScheidsrechterDialoog onClose={() => setOpen(false)} />}
    </>
  )
}
