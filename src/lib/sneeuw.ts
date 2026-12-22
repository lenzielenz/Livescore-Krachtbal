// Wanneer sneeuwt het op de site? (components/Sneeuw.tsx)
//   • de feestdagen: van 1 december tot en met Nieuwjaar — altijd;
//   • daarna enkel nog als het buiten vriest (temperatuur onder 0 °C).
// Puur, zodat de regel getest kan worden.

/** YYYY-MM-DD (Belgische dag) valt in de feestdagen: 1 december t.e.m. 1 januari. */
export function isFeestdagen(datumBE: string): boolean {
  const [, m, d] = datumBE.split('-').map(Number)
  return m === 12 || (m === 1 && d === 1)
}

export function sneeuwActief(datumBE: string, temperatuur: number | null): boolean {
  if (isFeestdagen(datumBE)) return true
  return temperatuur != null && temperatuur < 0
}

/** Pagina's zonder sneeuw: het aantekenscherm (focus) en de cast-ontvanger (tv-prestaties). */
export function sneeuwOpPad(pad: string): boolean {
  return !/^\/(scorekeeper|cast-tv|aftekenen|scheidsrechter)(\/|$)/.test(pad)
}
