'use client'

import type { ReactNode } from 'react'

import { useInFedShell } from './context'

// Toont iets enkel buiten het werkplatform. Voor de navigatie die een pagina zelf meebrengt (de
// tabbalk en tegels van "Mijn club"): staat de zijbalk er, dan staat alles daar al en is dit dubbel.
// Voor wie geen platform krijgt (een gewoon lid, een speler) blijft het gewoon staan.
export function BuitenWerkplatform({ children }: { children: ReactNode }) {
  return useInFedShell() ? null : <>{children}</>
}
