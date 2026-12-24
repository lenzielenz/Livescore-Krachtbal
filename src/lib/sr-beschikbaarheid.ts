import { brusselsParts, formatDateBE, shiftDateStr, zaterdagVan } from './datetime'

// Beschikbaarheid van scheidsrechters: per speeldag in blokken, zoals de federatie het altijd al vroeg
// (za voormiddag/namiddag/avond, zo voormiddag/namiddag). Puur, geen databank; gedeeld door het portaal
// (de scheidsrechter vult in) en het verdeelscherm (de verantwoordelijke ziet wie kan).

export const BLOKKEN = ['voormiddag', 'namiddag', 'avond'] as const
export type Blok = (typeof BLOKKEN)[number]
export type Antwoord = 'ja' | 'nee'

/** Wat iemand voor één dag doorgaf. Ontbreekt een blok, dan is het nog niet ingevuld. */
export type DagAntwoord = Partial<Record<Blok, Antwoord | null>>

export const BLOK_KORT: Record<Blok, string> = { voormiddag: 'VM', namiddag: 'NM', avond: 'Av' }

const isZondag = (dag: string) => brusselsParts(new Date(`${dag}T12:00:00Z`)).weekdayMon0 === 6

/** De blokken van een dag. Zondagavond bestaat niet apart: de namiddag loopt door tot het einde. */
export function blokkenVan(dag: string): Blok[] {
  return isZondag(dag) ? ['voormiddag', 'namiddag'] : [...BLOKKEN]
}

/** Van wanneer tot wanneer, zoals het op de tegel staat. */
export function blokUren(dag: string, blok: Blok): string {
  if (blok === 'voormiddag') return '9–13 u'
  if (blok === 'avond') return 'vanaf 17 u'
  return isZondag(dag) ? 'vanaf 13 u' : '13–17 u'
}

/** In welk blok valt deze aftrap (Belgische tijd)? */
export function blokVan(aftrapMs: number): Blok {
  const p = brusselsParts(new Date(aftrapMs))
  if (p.hour < 13) return 'voormiddag'
  if (p.hour < 17 || p.weekdayMon0 === 6) return 'namiddag'
  return 'avond'
}

/** Sleutel in een beschikbaarheidslijst: één scheidsrechter op één dag. */
export const dagSleutel = (officialId: number, dag: string) => `${officialId}|${dag}`

/** Een geldige kalenderdatum "jjjj-mm-dd"? (2026-02-31 niet) */
export function isDag(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && shiftDateStr(v, 0) === v
}

/** "16–17 januari", of "30 januari – 1 februari" over de maandgrens heen. */
export function weekendLabel(zaterdag: string, maand: 'long' | 'short' = 'long'): string {
  const zondag = shiftDateStr(zaterdag, 1)
  const d = (s: string, o: Intl.DateTimeFormatOptions) => formatDateBE(`${s}T12:00:00Z`, o)
  if (zaterdag.slice(0, 7) === zondag.slice(0, 7)) {
    return `${d(zaterdag, { day: 'numeric' })}–${d(zondag, { day: 'numeric', month: maand })}`
  }
  return `${d(zaterdag, { day: 'numeric', month: maand })} – ${d(zondag, { day: 'numeric', month: maand })}`
}

export type SpeelDag = { dag: string; blokken: Blok[] }
export type SpeelWeekend = { zaterdag: string; dagen: SpeelDag[] }

/**
 * De speelweekends, met zaterdag en zondag altijd erbij. Een midweekwedstrijd hoort bij het weekend dat
 * erop volgt en toont enkel de blokken waarin echt gespeeld wordt.
 */
export function speelWeekends(aftrappen: { dag: string; aftrap: number }[], extraZaterdagen: string[] = []): SpeelWeekend[] {
  const perWeek = new Map<string, Map<string, Set<Blok>>>()
  const week = (za: string) => {
    let w = perWeek.get(za)
    if (!w) {
      const zo = shiftDateStr(za, 1)
      w = new Map([
        [za, new Set(blokkenVan(za))],
        [zo, new Set(blokkenVan(zo))],
      ])
      perWeek.set(za, w)
    }
    return w
  }
  for (const za of extraZaterdagen) week(za)
  for (const a of aftrappen) {
    const w = week(zaterdagVan(a.dag))
    const s = w.get(a.dag) ?? new Set<Blok>()
    s.add(blokVan(a.aftrap))
    w.set(a.dag, s)
  }
  return [...perWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([zaterdag, dagen]) => ({
      zaterdag,
      dagen: [...dagen.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([dag, s]) => ({ dag, blokken: BLOKKEN.filter((b) => s.has(b)) })),
    }))
}

/** Afstand in vogelvlucht (km), of null als een van beide plaatsen niet gekend is. */
export function afstandKm(
  a: { lat?: number | null; lng?: number | null } | null | undefined,
  b: { lat?: number | null; lng?: number | null } | null | undefined,
): number | null {
  if (a?.lat == null || a.lng == null || b?.lat == null || b.lng == null) return null
  const r = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
