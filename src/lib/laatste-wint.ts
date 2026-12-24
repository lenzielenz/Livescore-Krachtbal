// Snel na elkaar tikken op hetzelfde vakje (kan → kan niet → leeg): per sleutel loopt er hoogstens één
// aanvraag, en daarna gaat enkel de laatste keuze nog mee. Zo kan een trage eerste aanvraag een latere
// keuze nooit overschrijven. Lukt de laatste niet, dan krijgt het scherm terug wat wél bewaard is.
export function laatsteWint<T>(stuur: (sleutel: string, waarde: T) => Promise<void>, opFout: (sleutel: string, bewaard: T, fout: Error) => void) {
  const lopend = new Map<string, { bewaard: T; wil?: { waarde: T } }>()
  return async (sleutel: string, waarde: T, vorig: T): Promise<void> => {
    const bezig = lopend.get(sleutel)
    if (bezig) {
      bezig.wil = { waarde }
      return
    }
    const s: { bewaard: T; wil?: { waarde: T } } = { bewaard: vorig, wil: { waarde } }
    lopend.set(sleutel, s)
    while (s.wil) {
      const nu = s.wil.waarde
      s.wil = undefined
      try {
        await stuur(sleutel, nu)
        s.bewaard = nu
      } catch (err) {
        if (!s.wil) opFout(sleutel, s.bewaard, err as Error)
      }
    }
    lopend.delete(sleutel)
  }
}
