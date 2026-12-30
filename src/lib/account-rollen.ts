import type { UserRole } from './access'

// De rollen in gewone woorden, voor het beheer van accounts. Een rol zegt wat iemand mag; de functies in een club (coach,
// trainer …) geeft de club zelf bij haar leden.

export type RolUitleg = { value: UserRole; label: string; meer: string; zin: string }

export const ROLGROEPEN: { titel: string; rollen: RolUitleg[] }[] = [
  {
    titel: 'Club',
    rollen: [
      { value: 'club-beheerder', label: 'Clubbeheerder', meer: 'Clubbeheerders', zin: 'Beheert de hele club' },
      { value: 'club-medewerker', label: 'Clubmedewerker', meer: 'Clubmedewerkers', zin: 'Helpt met leden en wedstrijden' },
      { value: 'club-lid', label: 'Clublid', meer: 'Clubleden', zin: 'Hoort bij de club' },
      { value: 'kapitein', label: 'Kapitein', meer: 'Kapiteins', zin: 'Tekent het wedstrijdblad' },
    ],
  },
  {
    titel: 'Wedstrijden',
    rollen: [
      { value: 'scheidsrechter', label: 'Scheidsrechter', meer: 'Scheidsrechters', zin: 'Fluit en keurt het blad goed' },
      { value: 'scorekeeper', label: 'Aantekenaar', meer: 'Aantekenaars', zin: 'Tekent wedstrijden aan' },
    ],
  },
  {
    titel: 'Federatie',
    rollen: [
      { value: 'federatie', label: 'Federatie', meer: 'Federatie', zin: 'Beheert de hele competitie' },
      { value: 'admin', label: 'Admin', meer: 'Admins', zin: 'Mag alles, ook rollen geven' },
    ],
  },
]

/** Van meeste naar minste rechten; een account zonder rol hieruit volgt gewoon mee. */
const RANG: UserRole[] = ['admin', 'federatie', 'scheidsrechter', 'club-beheerder', 'club-medewerker', 'club-lid', 'kapitein', 'scorekeeper']
const ALLE = new Map(ROLGROEPEN.flatMap((g) => g.rollen.map((r) => [r.value as string, r])))

export type RolFilter = UserRole
export const ROLFILTERS: { value: UserRole; meer: string }[] = [...RANG.map((v) => ({ value: v, meer: ALLE.get(v)!.meer })), { value: 'viewer' as UserRole, meer: 'Supporters' }]

export const hoogsteRol = (rollen: string[]): UserRole => RANG.find((r) => rollen.includes(r)) ?? ('viewer' as UserRole)
export const rolRang = (rollen: string[]): number => {
  const i = RANG.indexOf(hoogsteRol(rollen))
  return i < 0 ? RANG.length : i
}

/** "Scheidsrechter en clublid", "Supporter". Wie de standaardrol naast een echte rol heeft, is enkel die echte. */
export function rollenZin(rollen: string[]): string {
  const l = RANG.filter((r) => rollen.includes(r)).map((r) => ALLE.get(r)!.label)
  if (!l.length) return 'Supporter'
  return l.map((x, i) => (i ? x.toLowerCase() : x)).join(l.length > 2 ? ', ' : ' en ')
}

/** Zet een rol aan of uit. Zonder rol blijft iemand supporter, en supporter vervalt zodra er een echte rol is. */
export function wisselRol(rollen: string[], rol: UserRole): UserRole[] {
  const n = (rollen.includes(rol) ? rollen.filter((r) => r !== rol) : [...rollen, rol]).filter((r) => r !== 'viewer') as UserRole[]
  return n.length ? n : ['viewer']
}
