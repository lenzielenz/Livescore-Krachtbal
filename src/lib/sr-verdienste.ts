import { afstandKm } from './sr-beschikbaarheid'
import type { SrProfiel } from './scheidsrechter-planning'
import { berekenKwitantie } from './vergoeding'

// Wat levert een wedstrijd de scheidsrechter op? De vergoeding per wedstrijd plus de kilometers, zoals op de kwitantie.
// Vooraf is dat een schatting: we kennen de afstand in vogelvlucht. Over de weg is dat ongeveer een derde meer, heen en
// terug. Na de wedstrijd telt wat hij zelf op het blad invult.

/** Vogelvlucht → over de weg. */
const OMWEG = 1.3

export type Verdienste = { bedrag: number; km: number; /** Geschat, of ingevuld op het blad? */ geschat: boolean; /** De kilometers kennen we niet: er komt nog iets bij. */ kmOnbekend: boolean }

type Punt = { lat?: number | null; lng?: number | null } | null | undefined
export type TeBetalen = { id: number; dag: string; club: number | null; terrein: Punt; /** Kilometers op het blad. */ km?: number | null }

/** Rijdt hij zelf? Wie te voet, met de fiets, de bus of met een ander meekomt, krijgt vooraf geen kilometers beloofd. */
const rijdt = (p: Pick<SrProfiel, 'vervoer'>) => p.vervoer == null || p.vervoer === 'auto'

/**
 * Per wedstrijd wat hij krijgt. Fluit hij er meer op één dag op hetzelfde terrein, dan rijdt hij maar één keer:
 * de kilometers staan dan bij de eerste. `al` zijn wedstrijden die hij al heeft (voor de vrije wedstrijden).
 */
export function verdiensten(lijst: TeBetalen[], profiel: Pick<SrProfiel, 'vervoer' | 'lat' | 'lng'>, perKm: number, al: TeBetalen[] = []): Map<number, Verdienste> {
  const plek = (w: TeBetalen) => (w.club == null ? null : `${w.dag}|${w.club}`)
  const gereden = new Set(al.map(plek).filter((x) => x != null))
  const uit = new Map<number, Verdienste>()
  for (const w of lijst) {
    const p = plek(w)
    const nogEens = p != null && gereden.has(p)
    if (p != null && !al.length) gereden.add(p)
    const vogel = afstandKm(profiel, w.terrein)
    const geschat = w.km == null
    const km = w.km ?? (nogEens || !rijdt(profiel) || vogel == null ? 0 : Math.round(vogel * OMWEG * 2))
    uit.set(w.id, { bedrag: berekenKwitantie(1, km, perKm).totaal, km, geschat, kmOnbekend: geschat && !nogEens && rijdt(profiel) && vogel == null })
  }
  return uit
}
