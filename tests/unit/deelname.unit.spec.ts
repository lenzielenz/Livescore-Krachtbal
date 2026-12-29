import { describe, expect, it } from 'vitest'

import { deelnameOmTeBewaren, deelnameRijen, deelnameVoorstel, metDeelname, speeldeMee } from '@/lib/deelname'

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
  it('zonder wissels enkel het veld; wie scoorde, speelde ook', () => {
    expect(speeldeMee(rijen, [11, 12, 13, 14], [])).toEqual([11, 12, 13, 14])
    expect(speeldeMee(rijen, [11, 12, 13, 14], [], [16, 99])).toEqual([11, 12, 13, 14, 16])
  })
  it('vult de rijen van het blad aan', () => {
    const blad = [{ player: { id: 11, name: 'x' }, rugnummer: 1, ibGecontroleerd: true }, { player: 12, rugnummer: 2, deelgenomen: true }]
    expect(metDeelname(blad, [11]).map((r) => r.deelgenomen)).toEqual([true, false])
    expect(deelnameOmTeBewaren(blad, [11])).toEqual([{ player: 11, rugnummer: 1, ibGecontroleerd: true, deelgenomen: true }, { player: 12, rugnummer: 2, deelgenomen: false }])
    expect([deelnameVoorstel([12], rijen), deelnameVoorstel([], rijen).length]).toEqual([[12], 7])
  })
})
