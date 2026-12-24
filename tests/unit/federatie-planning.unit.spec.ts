import { describe, expect, it } from 'vitest'

import { maakKalender, roundRobin } from '@/lib/kalender-generator'
import { beoordeel, conflicten, LEEG_PROFIEL, MIN_TUSSENTIJD_MS, teKort, vulAutomatisch, type PlanWedstrijd } from '@/lib/scheidsrechter-planning'
import { blokVan, speelWeekends, weekendLabel } from '@/lib/sr-beschikbaarheid'

const paren = (rondes: [number, number][][]) => rondes.flat().map(([a, b]) => `${a}-${b}`)

describe('kalender opmaken', () => {
  it('iedereen speelt één keer thuis en één keer uit tegen iedereen', () => {
    for (const n of [2, 4, 5, 6, 7, 10]) {
      const ids = Array.from({ length: n }, (_, i) => i + 1)
      const rondes = roundRobin(ids)
      const alle = paren(rondes)
      expect(alle.length).toBe(n * (n - 1))
      expect(new Set(alle).size).toBe(alle.length)
      for (const a of ids) for (const b of ids) if (a !== b) expect(alle).toContain(`${a}-${b}`)
      // Niemand speelt twee keer op dezelfde speeldag.
      for (const ronde of rondes) {
        const spelers = ronde.flat()
        expect(new Set(spelers).size).toBe(spelers.length)
      }
    }
  })

  it('thuis en uit blijven in balans in de heenronde', () => {
    const ids = [1, 2, 3, 4, 5, 6, 7, 8]
    const heen = roundRobin(ids, true)
    for (const id of ids) {
      const thuis = heen.flat().filter(([a]) => a === id).length
      expect(Math.abs(thuis - (ids.length - 1) / 2)).toBeLessThanOrEqual(1)
    }
  })

  it('oneven aantal: één ploeg is elke speeldag vrij', () => {
    const rondes = roundRobin([1, 2, 3, 4, 5], true)
    expect(rondes.length).toBe(5)
    for (const r of rondes) expect(r.length).toBe(2)
  })

  it('data, vrije weekends en het thuisuur', () => {
    const k = maakKalender(
      [
        { id: 1, naam: 'A', thuisUur: '11:30' },
        { id: 2, naam: 'B' },
        { id: 3, naam: 'C' },
        { id: 4, naam: 'D' },
      ],
      { start: '2026-09-13', vrij: ['2026-09-20'], standaardUur: '14:00' },
    )
    const dagen = [...new Set(k.map((w) => w.datum))]
    expect(dagen.slice(0, 3)).toEqual(['2026-09-13', '2026-09-27', '2026-10-04'])
    expect(dagen.length).toBe(6)
    const thuisA = k.find((w) => w.thuis === 1)!
    // 11:30 Brusselse zomertijd = 09:30 UTC
    expect(thuisA.aftrapUtc.slice(11, 16)).toBe('09:30')
    const thuisB = k.find((w) => w.thuis === 2)!
    expect(thuisB.aftrapUtc.slice(11, 16)).toBe('12:00')
  })
})

describe('scheidsrechters plannen', () => {
  const t0 = Date.UTC(2026, 9, 25, 12)
  const w = (matchId: number, uurNa: number, clubs: number[], scheidsrechter: number | null = null): PlanWedstrijd => ({
    matchId,
    dag: '2026-10-25',
    aftrap: t0 + uurNa * 3600_000,
    clubs,
    scheidsrechter,
  })
  const refs = [
    { id: 10, naam: 'Anna', club: 1 },
    { id: 11, naam: 'Bert', club: null },
    { id: 12, naam: 'Cas', club: 3 },
  ]

  it('meldt dubbel geboekt en fluiten bij de eigen club', () => {
    const c = conflicten([w(1, 0, [1, 2], 10), w(2, 1, [3, 4], 11), w(3, 2, [5, 6], 11)], refs)
    expect(c.find((x) => x.matchId === 1)?.reden).toBe('fluit bij de eigen club')
    expect(c.filter((x) => x.matchId === 2 || x.matchId === 3).length).toBe(2)
  })

  it('vult eerlijk, niet bij de eigen club en niet dubbel', () => {
    const plan = vulAutomatisch([w(1, 0, [1, 2]), w(2, 0, [3, 4]), w(3, 0, [5, 6]), w(4, 4, [1, 5])], refs)
    expect(conflicten(plan, refs)).toEqual([])
    expect(plan.filter((x) => x.scheidsrechter != null).length).toBe(4)
    expect(plan.find((x) => x.matchId === 1)?.scheidsrechter).not.toBe(10)
    expect(plan.find((x) => x.matchId === 2)?.scheidsrechter).not.toBe(12)
  })

  it('laat bestaande toewijzingen staan en laat leeg wat niet kan', () => {
    const plan = vulAutomatisch([w(1, 0, [5, 6], 11), w(2, 0, [1, 3]), w(3, 0, [7, 8]), w(4, 0, [9, 2])], refs)
    expect(plan.find((x) => x.matchId === 1)?.scheidsrechter).toBe(11)
    // Wedstrijd 2: Anna (club 1) en Cas (club 3) mogen niet, Bert is bezet → leeg.
    expect(plan.find((x) => x.matchId === 2)?.scheidsrechter).toBeNull()
    expect(MIN_TUSSENTIJD_MS).toBeGreaterThan(0)
  })

  it('houdt rekening met beschikbaarheid, terreinen, clubs, reeksen en het maximum', () => {
    const fiets = { id: 20, naam: 'Fiets', profiel: { ...LEEG_PROFIEL, vervoer: 'fiets' as const, beperkt: true, terreinen: [1] } }
    const auto = { id: 21, naam: 'Auto', profiel: { ...LEEG_PROFIEL, nietClubs: [4], reeksen: ['LH'], maxPerDag: 1 } }
    const kan = { '20|2026-10-25': { voormiddag: 'ja', namiddag: 'ja' }, '21|2026-10-25': { voormiddag: 'nee', namiddag: 'ja' } } as const
    expect(beoordeel(w(1, 0, [1, 2]), fiets, [], kan).stand).toBe('kan')
    expect(beoordeel(w(1, 0, [2, 1]), fiets, [], kan)).toEqual({ stand: 'nee', redenen: ['komt met de fiets, terrein te ver'] })
    expect(beoordeel(w(1, 0, [3, 4]), auto, [], kan).redenen).toEqual(['fluit deze club niet'])
    expect(beoordeel({ ...w(1, 0, [3, 5]), reeks: 'U12' }, auto, [], kan).redenen).toEqual(['fluit deze reeks niet'])
    expect(beoordeel(w(1, -4, [3, 5]), auto, [], kan).redenen).toEqual(['gaf door: kan niet'])
    expect(beoordeel(w(1, 0, [3, 5]), auto, [w(2, 4, [6, 7])], kan).redenen).toEqual(['al 1 op die dag (maximum)'])
    expect(beoordeel(w(1, 0, [3, 5]), auto, []).stand).toBe('onbekend')
  })

  it('twee na elkaar op hetzelfde terrein kan, op een ander terrein niet', () => {
    expect(teKort(w(1, 0, [1, 2]), w(2, 1.25, [1, 3]))).toBe(false)
    expect(teKort(w(1, 0, [1, 2]), w(2, 1.25, [3, 1]))).toBe(true)
  })

  it('geeft de wedstrijd met de minste kandidaten voorrang', () => {
    // Enkel de fietser kan op terrein 1; op terrein 5 kunnen ze allebei.
    const fiets = { id: 20, naam: 'A', profiel: { ...LEEG_PROFIEL, beperkt: true, terreinen: [1, 5] } }
    const ander = { id: 21, naam: 'B', profiel: { ...LEEG_PROFIEL, beperkt: true, terreinen: [5] } }
    const plan = vulAutomatisch([w(1, 0, [5, 6]), w(2, 0, [1, 2])], [fiets, ander])
    expect(plan.map((x) => x.scheidsrechter)).toEqual([21, 20])
  })

  it('plant enkel wie ja zei als dat gevraagd wordt, en raakt andere weekends niet aan', () => {
    const kan = { '11|2026-10-25': { namiddag: 'ja' } } as const
    const alle = [w(1, 0, [1, 2]), w(2, 0, [3, 4]), w(3, 5, [5, 6])]
    const gevuld = vulAutomatisch(alle, refs, { beschikbaar: kan, enkelWieKan: true }).filter((x) => x.scheidsrechter != null)
    expect(gevuld.length).toBeGreaterThan(0)
    expect(new Set(gevuld.map((x) => x.scheidsrechter))).toEqual(new Set([11]))
    expect(vulAutomatisch(alle, refs, { enkel: new Set([1]) }).filter((x) => x.scheidsrechter != null).map((x) => x.matchId)).toEqual([1])
  })
})

describe('beschikbaarheid per blok', () => {
  it('legt elke aftrap in het juiste blok, in Belgische tijd', () => {
    const b = (iso: string) => blokVan(Date.parse(iso))
    expect(b('2027-01-16T11:59:00Z')).toBe('voormiddag') // za 12:59
    expect(b('2027-01-16T12:00:00Z')).toBe('namiddag') // za 13:00
    expect(b('2027-01-16T16:00:00Z')).toBe('avond') // za 17:00
    expect(b('2027-01-17T17:00:00Z')).toBe('namiddag') // zo 18:00: zondag kent geen avond
    expect(b('2027-07-10T11:00:00Z')).toBe('namiddag') // zomertijd: 13:00
  })

  it('zet zaterdag en zondag altijd in beeld, en een midweekwedstrijd bij het volgende weekend', () => {
    const [week] = speelWeekends([{ dag: '2027-01-13', aftrap: Date.parse('2027-01-13T19:00:00Z') }])
    expect(week).toEqual({
      zaterdag: '2027-01-16',
      dagen: [
        { dag: '2027-01-13', blokken: ['avond'] },
        { dag: '2027-01-16', blokken: ['voormiddag', 'namiddag', 'avond'] },
        { dag: '2027-01-17', blokken: ['voormiddag', 'namiddag'] },
      ],
    })
    expect(weekendLabel('2027-01-16')).toBe('16–17 januari')
    expect(weekendLabel('2027-07-31')).toBe('31 juli – 1 augustus')
  })
})
