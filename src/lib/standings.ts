// Klassementspunten voor de competitierangschikking.
// Conventie (KVKBF, door de federatie bevestigd): winst 4, gelijk 3, verlies 2,
// forfait 0. Het spelreglement bepaalt enkel de matchscore (rugworp = 2 punten),
// niet de klassementspunten — die staan hier.
export const STANDINGS_POINTS = { win: 4, draw: 3, loss: 2, forfait: 0 } as const

export type Forfait = 'none' | 'home' | 'away' | 'both'

export type StandingsMatch = {
  homeId: number
  awayId: number
  homeGoals: number
  awayGoals: number
  forfait: Forfait
  /** Optioneel: speeldatum (ISO), voor week-over-week vergelijking. computeStandings negeert dit. */
  date?: string
}

export type StandingRow = {
  teamId: number
  played: number
  won: number
  drawn: number
  lost: number
  forfaits: number
  goalsFor: number
  goalsAgainst: number
  diff: number
  points: number
  /** Afgetrokken strafpunten, enkel als er zijn. */
  strafpunten?: number
}

/** Vertaal de forfait-aanduiding van het wedstrijdblad (geen/thuis/uit/dubbel). */
export function forfaitFromUitslag(u: unknown): Forfait {
  switch (u) {
    case 'thuis':
      return 'home'
    case 'uit':
      return 'away'
    case 'dubbel':
      return 'both'
    default:
      return 'none'
  }
}

// Forfait-uitslag (KVKBF): de niet-forfaiterende ploeg wint met 30–0; bij dubbel forfait 0–0.
export const FORFAIT_GOALS = 30

/** De vaste eindstand die bij een forfait hoort, of null als er geen forfait is. */
export function forfaitScore(uitslag: unknown): { home: number; away: number } | null {
  switch (uitslag) {
    case 'thuis':
      return { home: 0, away: FORFAIT_GOALS }
    case 'uit':
      return { home: FORFAIT_GOALS, away: 0 }
    case 'dubbel':
      return { home: 0, away: 0 }
    default:
      return null
  }
}

/** Welke ploeg forfaiteerde, enkel af te leiden uit de eindstand zelf (30–0 of 0–30) — voor
 *  wedstrijden zonder wedstrijdblad (bv. via de federatie-import), die geen apart forfait-veld
 *  hebben. Een 0–0 valt hier bewust buiten: dat kan een echt (dubbel) forfait zijn, maar evengoed
 *  een niet-gespeelde/nog-niet-ingevulde wedstrijd — dat onderscheid kan de score alleen niet maken. */
export function forfaitFromScore(homeGoals: number, awayGoals: number): Forfait {
  if (homeGoals === 0 && awayGoals === FORFAIT_GOALS) return 'home'
  if (homeGoals === FORFAIT_GOALS && awayGoals === 0) return 'away'
  return 'none'
}

/** Klopt deze eindstand met het vaste forfait-patroon (30–0 of 0–30)? De ploeg die niet
 *  forfaiteerde, heeft er niets voor moeten doen — dus telt zo'n uitslag niet mee als "prestatie"
 *  (zwaarste zege, ploeg van de week, …). */
export function isForfaitScore(homeGoals: number, awayGoals: number): boolean {
  return forfaitFromScore(homeGoals, awayGoals) !== 'none'
}

/** Forfait van een wedstrijd: het wedstrijdblad (indien ingevuld) is altijd leidend — dat kent ook
 *  een dubbel forfait (0–0), wat de score alleen niet kan onderscheiden van een niet-gespeelde
 *  wedstrijd. Zonder wedstrijdblad (federatie-import) valt dit terug op het 30–0/0–30-patroon in
 *  de score, zodat zo'n forfait ook daar de forfaiterende ploeg 0 punten oplevert i.p.v. een
 *  gewone verlies-score (2 punten). */
export function resolveForfait(uitslag: unknown, homeGoals: number, awayGoals: number): Forfait {
  const explicit = forfaitFromUitslag(uitslag)
  return explicit !== 'none' ? explicit : forfaitFromScore(homeGoals, awayGoals)
}

/** Hoe gelijke punten beslist worden (computeStandings). */
export type Gelijkregel = 'competitie' | 'nacompetitie'

/**
 * Bouwt de rangschikking uit de afgelopen wedstrijden. `teamIds` (optioneel) zorgt
 * dat ook ploegen die nog niet speelden in de tabel staan (0 op alles).
 *
 * Gelijke punten, volgens het reglement:
 *  • competitie (RVIO art. 29): meeste gewonnen wedstrijden, dan het beste doelverschil. Voor de titel, een stijger of
 *    een daler telt dat niet: daar beslist een testwedstrijd (lib/seizoen.ts);
 *  • nacompetitie (RCVK item 35): eerst de onderlinge duels, tot en met hun doelverschil.
 * Is ook dat gelijk: doelpunten voor, dan teamId (stabiel).
 * `strafpunten` per ploeg gaan van de punten af (RVIO art. 28: wie weigert te stijgen, start met min zes).
 */
export function computeStandings(matches: StandingsMatch[], teamIds: number[] = [], opts: { gelijk?: Gelijkregel; strafpunten?: Map<number, number> } = {}): StandingRow[] {
  const table = new Map<number, StandingRow>()
  const row = (id: number): StandingRow => {
    let r = table.get(id)
    if (!r) {
      r = { teamId: id, played: 0, won: 0, drawn: 0, lost: 0, forfaits: 0, goalsFor: 0, goalsAgainst: 0, diff: 0, points: 0 }
      table.set(id, r)
    }
    return r
  }
  for (const id of teamIds) row(id)

  const P = STANDINGS_POINTS
  for (const m of matches) {
    const h = row(m.homeId)
    const a = row(m.awayId)
    h.played++
    a.played++
    h.goalsFor += m.homeGoals
    h.goalsAgainst += m.awayGoals
    a.goalsFor += m.awayGoals
    a.goalsAgainst += m.homeGoals

    if (m.forfait === 'both') {
      // Beide forfait: geen punten voor niemand.
      h.forfaits++
      a.forfaits++
    } else if (m.forfait === 'home') {
      h.forfaits++
      a.won++
      a.points += P.win
    } else if (m.forfait === 'away') {
      a.forfaits++
      h.won++
      h.points += P.win
    } else if (m.homeGoals > m.awayGoals) {
      h.won++
      h.points += P.win
      a.lost++
      a.points += P.loss
    } else if (m.homeGoals < m.awayGoals) {
      a.won++
      a.points += P.win
      h.lost++
      h.points += P.loss
    } else {
      h.drawn++
      a.drawn++
      h.points += P.draw
      a.points += P.draw
    }
  }

  for (const r of table.values()) {
    r.diff = r.goalsFor - r.goalsAgainst
    const straf = opts.strafpunten?.get(r.teamId)
    if (straf) {
      r.points -= straf
      r.strafpunten = straf
    }
  }
  const gewoon = (x: StandingRow, y: StandingRow) => y.won - x.won || y.diff - x.diff || y.goalsFor - x.goalsFor || x.teamId - y.teamId
  const rijen = [...table.values()].sort((x, y) => y.points - x.points || gewoon(x, y))
  if (opts.gelijk !== 'nacompetitie') return rijen
  // Per groep met evenveel punten een kleine rangschikking van enkel hun onderlinge duels.
  const uit: StandingRow[] = []
  for (let i = 0; i < rijen.length; ) {
    let j = i
    while (j < rijen.length && rijen[j].points === rijen[i].points) j++
    const groep = rijen.slice(i, j)
    if (groep.length > 1) {
      const ids = new Set(groep.map((r) => r.teamId))
      const onder = new Map(computeStandings(matches.filter((m) => ids.has(m.homeId) && ids.has(m.awayId)), [...ids]).map((r) => [r.teamId, r]))
      groep.sort((x, y) => {
        const [ox, oy] = [onder.get(x.teamId)!, onder.get(y.teamId)!]
        return oy.points - ox.points || oy.diff - ox.diff || gewoon(x, y)
      })
    }
    uit.push(...groep)
    i = j
  }
  return uit
}
