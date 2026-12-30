import type { StandingsMatch } from './standings'

/** Hoe een ploeg er de laatste tijd voor staat: haar laatste uitslagen, de recentste achteraan. */
export type Uitslag = 'W' | 'G' | 'V'

export function ploegvorm(wedstrijden: StandingsMatch[], teamId: number, hoeveel = 5): Uitslag[] {
  return wedstrijden
    .filter((m) => m.homeId === teamId || m.awayId === teamId)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
    .slice(-hoeveel)
    .map((m) => {
      const thuis = m.homeId === teamId
      if (m.forfait !== 'none') return m.forfait === 'both' || m.forfait === (thuis ? 'home' : 'away') ? 'V' : 'W'
      const saldo = (m.homeGoals - m.awayGoals) * (thuis ? 1 : -1)
      return saldo > 0 ? 'W' : saldo < 0 ? 'V' : 'G'
    })
}
