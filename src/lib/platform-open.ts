import { useSyncExternalStore } from 'react'

// Staat Mijn Krachtbal (components/fed-shell) nu open? De versiering van de site (sneeuw, vuurwerk) hangt in
// de root-layout, dus buiten het kader, en moet daar stil blijven: wie werkt, wil niets zien bewegen.
let open = 0
const luisteraars = new Set<() => void>()
const zeg = () => luisteraars.forEach((l) => l())

/** Roep aan zodra het kader er staat; het resultaat meldt het weer af. */
export function meldPlatformOpen(): () => void {
  open++
  zeg()
  return () => {
    open--
    zeg()
  }
}

const volg = (l: () => void) => {
  luisteraars.add(l)
  return () => void luisteraars.delete(l)
}

export const isPlatformOpen = (): boolean => open > 0
export const usePlatformOpen = (): boolean => useSyncExternalStore(volg, isPlatformOpen, () => false)
