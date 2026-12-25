import { describe, expect, it } from 'vitest'

import { platformBlokken } from '@/lib/platform-nav'
import { readSimpleScore } from '@/lib/simple-score'
import { leesTestStand, startStand, TEST_AANTAL, testId, testNaam, testRoster, testZicht, vanTestId, zetVeld } from '@/lib/testspelers'

const nu = { live: true, half: 1, clock: 60, ts: 1000 }

describe('testspelers', () => {
  it('vijf per ploeg, elk met een eigen negatief id', () => {
    const r = testRoster(7, 8)
    expect(TEST_AANTAL).toBe(5)
    expect([r.filter((p) => p.teamId === 7).length, r.filter((p) => p.teamId === 8).length]).toEqual([5, 5])
    expect(new Set(r.map((p) => p.id)).size).toBe(10)
    expect(r.every((p) => p.id < 0)).toBe(true)
    for (const p of r) expect(vanTestId(p.id)).toEqual({ side: p.teamId === 7 ? 'home' : 'away', nr: p.shirtNumber })
  })

  it('geen testspeler: een echt id, nul, een zesde, of onzin', () => {
    for (const x of [1, 0, -6, -10, -16, -1.5, NaN, 'x', null, undefined]) expect(vanTestId(x), String(x)).toBeNull()
  })

  it('een wissel tijdens de wedstrijd wordt genoteerd, vooraf niet', () => {
    const s = zetVeld(startStand(), 'home', [5, 2, 3, 4], nu)
    expect(s.home.veld).toEqual([5, 2, 3, 4])
    expect(s.wissels).toEqual([{ side: 'home', uit: 1, in: 5, half: 1, clock: 60, ts: 1000 }])
    expect(s.away.veld).toEqual([1, 2, 3, 4])
    expect(zetVeld(startStand(), 'home', [5, 2, 3, 4], { ...nu, live: false }).wissels).toEqual([])
    expect(zetVeld(startStand(), 'home', [4, 3, 2, 1], nu).wissels).toEqual([])
  })

  it('vier verschillende spelers, niet meer en niet minder', () => {
    for (const v of [[1, 2, 3], [1, 2, 3, 4, 5], [1, 1, 2, 3], [1, 2, 3, 6]]) expect(() => zetVeld(startStand(), 'home', v, nu)).toThrow()
  })

  it('rare bewaarde gegevens worden een geldige opstelling', () => {
    expect(leesTestStand(null)).toBeUndefined()
    expect(leesTestStand({ home: { veld: [9], kapitein: 'x' }, wissels: [{ side: 'home', uit: 1 }, 3] })).toEqual(startStand())
  })

  it('blijven bewaard naast het gewone doelpunt, en zonder testspelers is er niets te zien', () => {
    const s = readSimpleScore({ simpleScore: { goals: [{ side: 'home', points: 2, half: 1, clock: 5, ts: 1, test: 3 }, { side: 'home', points: 1, half: 1, clock: 6, ts: 2, test: 9 }], crosses: {} } })
    expect(s.goals.map((g) => g.test)).toEqual([3, undefined])
    expect(s.goals[0]).not.toHaveProperty('scorerName')
    expect(testZicht(s)?.verloop).toEqual([{ soort: 'doel', side: 'home', half: 1, clock: 5, ts: 1, punten: 2, nr: 3 }])
    expect(readSimpleScore({ simpleScore: { goals: [], crosses: {} } })).toEqual({ goals: [], crosses: { home: 0, away: 0 } })
    expect(testZicht(readSimpleScore(null))).toBeNull()
  })

  it('zicht: opstelling, kapitein en verloop in volgorde', () => {
    const t = zetVeld(startStand(), 'away', [1, 2, 3, 5], nu)
    const z = testZicht({ goals: [{ side: 'home', points: 1, half: 1, clock: 90, ts: 2000, test: 2 }], test: { ...t, away: { ...t.away, kapitein: 2 } } })!
    expect(z.veld.away).toEqual([1, 2, 3, 5].map((n) => testId('away', n)))
    expect(z.kapitein).toEqual({ home: testId('home', 1), away: testId('away', 2) })
    expect(z.verloop.map((r) => r.soort)).toEqual(['wissel', 'doel'])
    expect(testNaam('home', 2)).not.toBe(testNaam('away', 2))
  })

  it('het recht geeft een ingang in het menu', () => {
    const taken = platformBlokken({ id: 1, roles: ['viewer'] }, ['testspelers']).find((b) => b.key === 'taken')
    expect(taken?.groepen[0]?.items.map((i) => i.href)).toEqual(['/scorekeeper'])
    expect(platformBlokken({ id: 1, roles: ['viewer'] }).some((b) => b.key === 'taken')).toBe(false)
  })
})
