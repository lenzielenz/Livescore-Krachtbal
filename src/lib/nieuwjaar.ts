// De nieuwjaarseditie van de site (components/Nieuwjaar.tsx, components/NieuwjaarBalk.tsx): vuurwerk en
// een slinger in plaats van sneeuw. Van 27 december tot en met 10 januari, elk jaar opnieuw: zo zien de
// clubs de wens ook nog in het eerste speelweekend van het jaar.
// Puur, zodat de regels getest kunnen worden.

/** YYYY-MM-DD (Belgische dag) valt in de nieuwjaarseditie. */
export function isNieuwjaar(datumBE: string): boolean {
  const [, m, d] = datumBE.split('-').map(Number)
  return (m === 12 && d >= 27) || (m === 1 && d <= 10)
}

/** De vernieuwde site: in januari 2027 krijgt iedereen één keer te zien wat er nieuw is (components/NieuwDitJaar.tsx). */
export const isVernieuwd = (datumBE: string): boolean => datumBE.startsWith('2027-01-')

/** Het jaar dat we vieren: in december het volgende, in januari het huidige. */
export function feestjaar(datumBE: string): number {
  const [j, m] = datumBE.split('-').map(Number)
  return m === 12 ? j + 1 : j
}

/** Middernacht op 1 januari in België (altijd wintertijd). */
export const middernacht = (jaar: number): number => Date.parse(`${jaar}-01-01T00:00:00+01:00`)

const twee = (n: number) => String(n).padStart(2, '0')

/** "Nog 2 dagen", de laatste 24 uur "Nog 03:12:45", en null zodra het nieuwe jaar begonnen is. */
export function aftellen(nu: number, jaar: number): string | null {
  const s = Math.ceil((middernacht(jaar) - nu) / 1000)
  if (s <= 0) return null
  if (s > 86_400) return `Nog ${Math.ceil(s / 86_400)} dagen`
  return `Nog ${twee(Math.floor(s / 3600))}:${twee(Math.floor(s / 60) % 60)}:${twee(s % 60)}`
}

/** Vuurwerk hoort niet over cijfers: niet op de wedstrijdpagina, de rangschikking, de erelijst, de kantine-tv of het veldscherm. */
export function vuurwerkOpPad(pad: string): boolean {
  return !/^\/(match|rangschikking|erelijst|kantine|veld)(\/|$)/.test(pad)
}

/** Een salvo vragen aan het canvas (components/Nieuwjaar.tsx). */
export const VUURWERK = 'kb-vuurwerk'
