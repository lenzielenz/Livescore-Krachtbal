import { reeksGroep } from './reeks-groepen'

// Wat doet iemand in de club, in gewone woorden: "Coach van U18 Jongens en U12". Voor Coaches & trainers.

export type PloegKeuze = { id: number; naam: string; reeks: string | null }

export const FUNCTIES: { value: string; label: string }[] = [
  { value: 'coach', label: 'Coach' },
  { value: 'trainer', label: 'Trainer' },
  { value: 'jeugdverantwoordelijke', label: 'Jeugdverantwoordelijke' },
  { value: 'speler', label: 'Speler' },
  { value: 'lid', label: 'Lid' },
]

const som = (l: string[]) => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} en ${l[l.length - 1]}`)
const hoofdletter = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** `mist`: hij is coach of trainer, maar er staat nog geen ploeg bij. Dan kan hij niets doen. */
export function functieZin(functies: string[], teams: number[], ploegen: PloegKeuze[]): { tekst: string; mist: boolean } {
  const van = ploegen.filter((p) => teams.includes(p.id)).map((p) => p.naam)
  const leidt = ['coach', 'trainer'].filter((f) => functies.includes(f))
  const mist = leidt.length > 0 && !van.length
  const delen = [
    ...(leidt.length ? [`${som(leidt)}${van.length ? ` van ${som(van)}` : ''}`] : []),
    ...['jeugdverantwoordelijke', 'speler', 'lid'].filter((f) => functies.includes(f)),
  ]
  return { tekst: hoofdletter(delen.join(' · ')), mist }
}

/** De ploegen om uit te kiezen, onder Heren, Dames, Jeugd en de rest. */
export function ploegGroepen(ploegen: PloegKeuze[]): { titel: string; ploegen: PloegKeuze[] }[] {
  const groep = (p: PloegKeuze) => (!p.reeks || /^(recreatief|beker|andere)$/.test(p.reeks) ? 'Andere' : { heren: 'Heren', dames: 'Dames', jeugd: 'Jeugd' }[reeksGroep(p.reeks)])
  return ['Jeugd', 'Dames', 'Heren', 'Andere'].map((titel) => ({ titel, ploegen: ploegen.filter((p) => groep(p) === titel) })).filter((g) => g.ploegen.length)
}
