import { isNieuwjaar } from './nieuwjaar'

// Wanneer sneeuwt het op de site? (components/Sneeuw.tsx)
//   • van 1 december tot en met tweede kerstdag — altijd;
//   • van 27 december tot en met 10 januari nooit: dan is het de nieuwjaarseditie (lib/nieuwjaar.ts);
//   • daarna enkel nog als het buiten vriest (temperatuur onder 0 °C).
// Puur, zodat de regel getest kan worden.

/** YYYY-MM-DD (Belgische dag) valt in de kersttijd: 1 t.e.m. 26 december. */
export function isFeestdagen(datumBE: string): boolean {
  const [, m] = datumBE.split('-').map(Number)
  return m === 12 && !isNieuwjaar(datumBE)
}

export function sneeuwActief(datumBE: string, temperatuur: number | null): boolean {
  if (isNieuwjaar(datumBE)) return false
  if (isFeestdagen(datumBE)) return true
  return temperatuur != null && temperatuur < 0
}

/** Pagina's zonder sneeuw of vuurwerk: het aantekenscherm en het stemmen (focus) en de cast-ontvanger (tv-prestaties). */
export function sneeuwOpPad(pad: string): boolean {
  return !/^\/(scorekeeper|cast-tv|aftekenen|scheidsrechter|opstelling|referendum)(\/|$)/.test(pad)
}
