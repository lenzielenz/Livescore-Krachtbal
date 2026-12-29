import { createLimiter } from './concurrency'

// Kort onthouden wat voor iedereen hetzelfde is (de kaarten van een speeldag, de lijst speeldagen).
//
// Achtergrond (2026-12-22): de startpagina las bij élk bezoek de hele kalender en alle standen van de dag
// opnieuw. Een scanner die in tien seconden dertig keer / opvroeg, liet het geheugen van de server een halve
// gigabyte groeien, en dat bleef staan: Railway rekent geheugen per minuut aan. Drie regels:
//  1. binnen `ttlMs` krijgt iedereen hetzelfde antwoord;
//  2. wie iets vraagt dat net geladen wordt, wacht op díe lading in plaats van een tweede te starten;
//  3. hooguit `gelijktijdig` ladingen tegelijk, ook als iemand dertig verschillende dagen opvraagt.
// Het aantal bewaarde antwoorden is begrensd (`max`, oudste eruit), anders wordt dit zelf een geheugenlek.
//
// Enkel voor gegevens zonder iets persoonlijks erin. Wie het antwoord krijgt, mag het niet wijzigen.

type Opties<T> = {
  ttlMs: number
  max: number
  gelijktijdig?: number
  /** Geeft false terug voor een antwoord dat niet bewaard mag worden (bv. leeg na een databankfout). */
  bewaar?: (waarde: T) => boolean
  nu?: () => number
}

export function createKortGeheugen<T>({ ttlMs, max, gelijktijdig = 2, bewaar = () => true, nu = Date.now }: Opties<T>) {
  const bewaard = new Map<string, { tot: number; waarde: T }>()
  const bezig = new Map<string, Promise<T>>()
  const limiet = createLimiter(gelijktijdig)

  return {
    haal(sleutel: string, laad: () => Promise<T>): Promise<T> {
      const treffer = bewaard.get(sleutel)
      if (treffer && treffer.tot > nu()) return Promise.resolve(treffer.waarde)
      const lopend = bezig.get(sleutel)
      if (lopend) return lopend

      const lading = limiet(laad)
        .then((waarde) => {
          bewaard.delete(sleutel)
          if (bewaar(waarde)) bewaard.set(sleutel, { tot: nu() + ttlMs, waarde })
          while (bewaard.size > max) bewaard.delete(bewaard.keys().next().value as string)
          return waarde
        })
        .finally(() => bezig.delete(sleutel))
      bezig.set(sleutel, lading)
      return lading
    },
    get aantal(): number {
      return bewaard.size
    },
  }
}
