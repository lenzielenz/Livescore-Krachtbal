import type { Where } from 'payload'

// Een ploeg kan binnen één seizoen van reeks veranderen: na de heenronde verdeelt de federatie U12 A en B opnieuw over
// U12-1, U12-2 en U12-3, soms met een andere naam ("KBK Ichtegem A" wordt "KBK Ichtegem 1"). De ploeg blijft dezelfde
// (spelers, coach, wedstrijden); teams.reeks en teams.name zijn de huidige. Waar ze vroeger speelde en hoe ze daar heette
// staat in teams.vroeger, zodat de eerste stand blijft kloppen en een uitgestelde wedstrijd haar ploeg nog vindt.

export type VroegereReeks = { seizoen: string; reeks: string; naam: string }
type Ploeg = { name?: unknown; reeks?: unknown; vroeger?: unknown }

/** Eén lijn per reeks: "2026-2027|U12A|KBK Ichtegem A". */
export const schrijfVroeger = (l: VroegereReeks[]): string => l.map((v) => `${v.seizoen}|${v.reeks}|${v.naam}`).join('\n')

export function leesVroeger(ploeg: unknown): VroegereReeks[] {
  return String((ploeg as Ploeg | null)?.vroeger ?? '')
    .split('\n')
    .map((r) => r.split('|'))
    .filter((d) => d.length >= 3 && d[1])
    .map(([seizoen, reeks, ...naam]) => ({ seizoen: seizoen!, reeks: reeks!, naam: naam.join('|') }))
}

/** Alle ploegen die in deze reeks spelen of er dit seizoen begonnen. */
export const inReeks = (reeks: string): Where => ({ or: [{ reeks: { equals: reeks } }, { vroeger: { contains: `|${reeks}|` } }] })

/** Elke naam waaronder een ploeg in een reeks bekend is, de huidige eerst. */
export function namenVan(ploeg: unknown): { naam: string; reeks: string }[] {
  const p = ploeg as Ploeg
  return [{ naam: String(p?.name ?? ''), reeks: String(p?.reeks ?? '') }, ...leesVroeger(ploeg).map(({ naam, reeks }) => ({ naam, reeks }))]
}

/** Hoe de ploeg heette in de reeks van die wedstrijd of stand. */
export function naamInReeks(ploeg: unknown, reeks: unknown, seizoen?: string | null): string {
  const p = ploeg as Ploeg
  if (p?.reeks !== reeks) {
    const v = leesVroeger(ploeg).find((x) => x.reeks === reeks && (!seizoen || x.seizoen === seizoen))
    if (v) return v.naam
  }
  return String(p?.name ?? '')
}
