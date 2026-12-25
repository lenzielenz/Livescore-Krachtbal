import { describe, expect, it } from 'vitest'

import { deelnameRijen, speeldeMee } from '@/lib/deelname'

const rijen = deelnameRijen([1, 2, 3, 4, 5, 6, 7].map((n) => ({ player: { id: 10 + n, name: `Speler ${n}`, shirtNumber: 90 + n }, rugnummer: n === 7 ? null : n })))

describe('wie speelde', () => {
  it('leest de selectie, met het nummer van het blad of anders van de speler', () => {
    expect(rijen[0]).toEqual({ id: 11, naam: 'Speler 1', rugnummer: 1, deelgenomen: false })
    expect(rijen[6].rugnummer).toBe(97)
    expect(deelnameRijen(null)).toEqual([])
    expect(deelnameRijen([{ player: 5, rugnummer: 2, deelgenomen: true }])).toEqual([{ id: 5, naam: '#5', rugnummer: 2, deelgenomen: true }])
  })
  it('het veld op het einde en iedereen die gewisseld werd', () => {
    expect(speeldeMee(rijen, [15, 12, 13, 14], ['#1 Speler 1 → #5 Speler 5'])).toEqual([11, 12, 13, 14, 15])
    // Erin en weer eruit: speelde ook.
    expect(speeldeMee(rijen, [11, 12, 13, 14], ['#1 Speler 1 → #97 Speler 7', '#97 Speler 7 → #1 Speler 1'])).toEqual([11, 12, 13, 14, 17])
  })
  it('zonder wissels de hele selectie; een bevestiging blijft staan', () => {
    expect(speeldeMee(rijen, [11, 12, 13, 14], [])).toHaveLength(7)
    expect(speeldeMee(rijen.map((r) => ({ ...r, deelgenomen: r.id === 16 })), [11], ['#1 Speler 1 → #5 Speler 5'])).toEqual([16])
  })
})
