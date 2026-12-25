'use client'

import type { ReactNode } from 'react'

import { useHeeftBlok } from './context'

// Toont iets enkel als het blok "Mijn club" niet in de zijbalk staat. Voor de navigatie die de
// clubpagina zelf meebrengt (de tabbalk en tegels): staat het blok er, dan staat alles daar al en is
// dit dubbel. Voor wie dat blok niet heeft (een gewoon lid, een speler) blijft het staan.
export function BuitenWerkplatform({ children }: { children: ReactNode }) {
  return useHeeftBlok('club') ? null : <>{children}</>
}
