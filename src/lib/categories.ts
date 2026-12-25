// Categorie bepaalt speelduur, worpaantal en balgewicht — bron: RCVK, geldig vanaf 1/7/2026.
// Eén bron van waarheid, gedeeld door Teams, Matches en de regellogica (fase 3).

export const CATEGORIES = ['U12', 'U14', 'U16', 'U18', 'U20', 'senioren'] as const

export type Category = (typeof CATEGORIES)[number]

// Tornooien hebben ook instapreeksen die niet in de gewone competitiekalender voorkomen.
// Hou deze lijst apart, zodat U8/U10 enkel in de tornooisectie verschijnen.
export const TOURNAMENT_CATEGORIES = ['U8', 'U10', ...CATEGORIES] as const
export type TournamentCategory = (typeof TOURNAMENT_CATEGORIES)[number]

export const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({
  label: c === 'senioren' ? 'Senioren' : c,
  value: c,
}))

export const TOURNAMENT_CATEGORY_OPTIONS = TOURNAMENT_CATEGORIES.map((c) => ({
  label: c === 'senioren' ? 'Senioren' : c,
  value: c,
}))

// Jeugd = U8 t/m U16 (kortere helften).
const YOUTH: ReadonlySet<TournamentCategory> = new Set<TournamentCategory>(['U8', 'U10', 'U12', 'U14', 'U16'])

// Eén worp extra per opzet: U8 t/m U14. Sinds het seizoen 2026-2027 spelen ook de U16-jongens met drie worpen
// (RCVK 2026, §6.8); de U16-meisjes deden dat al. Een balbezit onthoudt zijn eigen worpaantal (possessions.
// throwsAllowed), dus wedstrijden van vóór de wijziging veranderen niet.
const EXTRA_WORP: ReadonlySet<TournamentCategory> = new Set<TournamentCategory>(['U8', 'U10', 'U12', 'U14'])

export type CategoryConfig = {
  /** Lengte van één helft in seconden. */
  halfDurationSeconds: number
  /** Worpen bij opzet vanaf eigen helft. */
  throwsFromOwnHalf: number
  /** Worpen bij opzet op tegenhelft. */
  throwsFromOpponentHalf: number
  isYouth: boolean
}

export function categoryConfig(category: TournamentCategory): CategoryConfig {
  const isYouth = YOUTH.has(category)
  const extra = EXTRA_WORP.has(category) ? 1 : 0
  return {
    // 2×20 min jeugd, 2×25 min U18/U20/senioren.
    halfDurationSeconds: (isYouth ? 20 : 25) * 60,
    // Eigen helft: 3 worpen (4 t/m U14). Tegenhelft: 2 (3 t/m U14).
    throwsFromOwnHalf: 3 + extra,
    throwsFromOpponentHalf: 2 + extra,
    isYouth,
  }
}
