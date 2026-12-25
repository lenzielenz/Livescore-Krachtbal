'use client'

import { createContext, useContext } from 'react'

import type { BlokSleutel } from '@/lib/platform-nav'

// Staat deze pagina binnen het platform (de zijbalk)? Dan trekt de gewone SiteHeader zich terug: de
// zijbalk en de topbalk nemen navigatie, meldingen en account over. Zo hoeven de pagina's die zelf
// <SiteHeader> renderen niet aangepast te worden. De waarde: welke blokken er in het menu staan.
const FedShellContext = createContext<BlokSleutel[] | null>(null)

export const FedShellProvider = FedShellContext.Provider
export const useInFedShell = (): boolean => useContext(FedShellContext) != null
export const useHeeftBlok = (blok: BlokSleutel): boolean => useContext(FedShellContext)?.includes(blok) ?? false
