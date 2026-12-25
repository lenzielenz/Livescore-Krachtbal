// Een vergadering: de vorm en de regels zonder databank, voor scherm, PDF en server samen.

export type Aanwezig = { n: string; u: number | null; s: 'ja' | 'verontschuldigd' | 'nee' | null }
export type Actie = { id: string; t: string; wie: string; u: number | null; tegen: string | null; klaar: boolean }
export type Punt = { id: string; t: string; v: string; b: string; acties: Actie[] }
/** Een taak uit een vorige vergadering die nog open staat. */
export type OpenActie = Actie & { van: number; datum: string }

export const STANDAARD_PUNTEN = ['Vorig verslag', 'Open taken', 'Varia']
export const MAX_PUNTEN = 40
export const MAX_ACTIES = 20

export const nieuwId = (): string => Math.random().toString(36).slice(2, 10).padEnd(8, '0')
const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{1,12}$/.test(v)
const tekst = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').slice(0, max).trim() : '')
const getal = (v: unknown) => (Number.isInteger(v) && Number(v) > 0 ? Number(v) : null)
const isDag = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

export function leesActie(v: unknown): Actie | null {
  const a = v as Record<string, unknown> | null
  const t = tekst(a?.t, 200)
  if (!t) return null
  return { id: isId(a!.id) ? a!.id : nieuwId(), t, wie: tekst(a!.wie, 80), u: getal(a!.u), tegen: isDag(a!.tegen) ? a!.tegen : null, klaar: a!.klaar === true }
}

export function leesPunt(v: unknown): Punt | null {
  const p = v as Record<string, unknown> | null
  const t = tekst(p?.t, 160)
  if (!t) return null
  return {
    id: isId(p!.id) ? p!.id : nieuwId(),
    t,
    v: tekst(p!.v, 20_000),
    b: tekst(p!.b, 2_000),
    acties: (Array.isArray(p!.acties) ? p!.acties : []).slice(0, MAX_ACTIES).map(leesActie).filter((a): a is Actie => a != null),
  }
}
export const leesPunten = (v: unknown): Punt[] => (Array.isArray(v) ? v : []).slice(0, MAX_PUNTEN).map(leesPunt).filter((p): p is Punt => p != null)

export function leesAanwezig(v: unknown): Aanwezig[] {
  return (Array.isArray(v) ? v : [])
    .slice(0, 80)
    .map((a: Record<string, unknown> | null) => ({ n: tekst(a?.n, 80), u: getal(a?.u), s: a?.s === 'ja' || a?.s === 'verontschuldigd' || a?.s === 'nee' ? a.s : null }))
    .filter((a) => a.n) as Aanwezig[]
}

const RONDE: Aanwezig['s'][] = [null, 'ja', 'verontschuldigd', 'nee']
/** Tikken op een naam: niets, aanwezig, verontschuldigd, afwezig, en opnieuw. */
export const volgende = (s: Aanwezig['s']): Aanwezig['s'] => RONDE[(RONDE.indexOf(s) + 1) % RONDE.length]!

/** Een punt verplaatsen: één plaats hoger of lager. */
export function schuif(punten: Punt[], id: string, stap: -1 | 1): Punt[] {
  const i = punten.findIndex((p) => p.id === id)
  const j = i + stap
  if (i < 0 || j < 0 || j >= punten.length) return punten
  const uit = [...punten]
  ;[uit[i], uit[j]] = [uit[j]!, uit[i]!]
  return uit
}

/** Is er al iets opgeschreven? Een leeg verslag gaat niet naar buiten. */
export const heeftVerslag = (punten: Punt[]): boolean => punten.some((p) => p.v || p.b || p.acties.length)
