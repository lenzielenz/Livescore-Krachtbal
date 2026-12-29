import { describe, expect, it } from 'vitest'

import { platformBlokken } from '@/lib/platform-nav'
import { readSimpleScore } from '@/lib/simple-score'
import { haalSpeler, kanWeg, leesTestStand, startStand, TERUG_MS, TEST_AANTAL, TEST_MAX, testData, testId, testRoster, testVerloop, vanTestId, vrijTestNummer, zetKapitein, zetSpeler, zetTeken, zetVeld } from '@/lib/testspelers'

const nu = { live: true, half: 1, clock: 60, ts: 1_000_000 }
const beeld = `data:image/png;base64,${'A'.repeat(400)}`

describe('testspelers', () => {
  it('vijf per ploeg, elk met een eigen negatief id', () => {
    const r = testRoster(startStand(), 7, 8)
    expect(TEST_AANTAL).toBe(5)
    expect([r.filter((p) => p.teamId === 7).length, r.filter((p) => p.teamId === 8).length]).toEqual([5, 5])
    expect(new Set(r.map((p) => p.id)).size).toBe(10)
    for (const p of r) expect(vanTestId(p.id)).toEqual({ side: p.teamId === 7 ? 'home' : 'away', k: p.shirtNumber })
  })

  it('geen testspeler: een echt id, nul of onzin', () => {
    for (const x of [1, 0, -100, -200, -1.5, NaN, 'x', null, undefined]) expect(vanTestId(x), String(x)).toBeNull()
  })

  it('bijzetten: het volgende nummer staat klaar, en het blijft bij acht', () => {
    let s = startStand()
    for (const naam of ['Noor', '  Wout   Maes ', '']) s = zetSpeler(s, 'home', { nr: vrijTestNummer(s.home), naam })
    expect(s.home.spelers.slice(5)).toEqual([{ k: 6, nr: 6, naam: 'Noor' }, { k: 7, nr: 7, naam: 'Wout Maes' }, { k: 8, nr: 8, naam: '' }])
    expect(testRoster(s, 1, 2).find((p) => p.shirtNumber === 8 && p.teamId === 1)?.name).toBe('Nr. 8')
    expect(s.home.spelers).toHaveLength(TEST_MAX)
    expect(() => zetSpeler(s, 'home', { nr: 9, naam: 'x' })).toThrow('Hoogstens 8')
  })

  it('wijzigen: nummer en naam, geen dubbel of leeg nummer', () => {
    const s = zetSpeler(startStand(), 'away', { k: 2, nr: 14, naam: 'Griet' })
    expect(s.away.spelers[1]).toEqual({ k: 2, nr: 14, naam: 'Griet' })
    expect(() => zetSpeler(s, 'away', { k: 1, nr: 14, naam: 'x' })).toThrow('al bezet')
    for (const nr of ['', 'x', -1, 1.5, 1000]) expect(() => zetSpeler(s, 'away', { k: 1, nr, naam: 'x' }), String(nr)).toThrow()
    expect(() => zetSpeler(s, 'away', { k: 9, nr: 9, naam: 'x' })).toThrow()
  })

  it('weghalen kan enkel wie niet meespeelt', () => {
    const d = { stand: startStand(), doelen: [] }
    expect(kanWeg(d, 'home', 5)).toBe(true)
    expect(haalSpeler(d, 'home', 5).home.spelers).toHaveLength(4)
    expect(kanWeg(d, 'home', 1)).toBe(false)
    expect(kanWeg({ ...d, doelen: [{ side: 'home', k: 5, punten: 1, half: 1, clock: 1, ts: 1 }] }, 'home', 5)).toBe(false)
    const gewisseld = zetVeld(zetVeld(d.stand, 'home', [5, 2, 3, 4], nu), 'home', [1, 2, 3, 4], { ...nu, ts: nu.ts + TERUG_MS })
    expect(gewisseld.wissels).toHaveLength(2)
    expect(() => haalSpeler({ stand: gewisseld, doelen: [] }, 'home', 5)).toThrow('speelt mee')
  })

  it('een wissel wordt genoteerd, vooraf niet, en meteen terugdraaien wist hem', () => {
    const s = zetVeld(startStand(), 'home', [5, 2, 3, 4], nu)
    expect(s.wissels).toEqual([{ side: 'home', uit: 1, in: 5, half: 1, clock: 60, ts: nu.ts }])
    expect(s.away.veld).toEqual([1, 2, 3, 4])
    const ander = zetVeld(s, 'away', [5, 2, 3, 4], nu)
    expect(zetVeld(ander, 'home', [1, 2, 3, 4], { ...nu, ts: nu.ts + 5000 }).wissels.map((w) => w.side)).toEqual(['away'])
    expect(zetVeld(startStand(), 'home', [5, 2, 3, 4], { ...nu, live: false }).wissels).toEqual([])
    for (const v of [[1, 2, 3], [1, 2, 3, 4, 5], [1, 1, 2, 3], [1, 2, 3, 6]]) expect(() => zetVeld(startStand(), 'home', v, nu)).toThrow()
  })

  it('kapitein en handtekeningen', () => {
    expect(zetKapitein(startStand(), 'home', 4).home.kapitein).toBe(4)
    expect(() => zetKapitein(startStand(), 'home', 9)).toThrow()
    const s = zetTeken(startStand(), 'kapiteinThuis', ' Anna ', beeld, '2026-12-25T12:00:00Z')
    expect(s.tekens.kapiteinThuis).toEqual({ naam: 'Anna', beeld, op: '2026-12-25T12:00:00Z' })
    expect(() => zetTeken(s, 'kapiteinThuis', 'Anna', beeld, '')).toThrow('staat er al')
    expect(() => zetTeken(s, 'iemand', 'Anna', beeld, '')).toThrow()
    for (const b of ['', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,"><script>', `data:image/png;base64,${'A'.repeat(100_000)}`]) expect(() => zetTeken(s, 'scheidsrechter', 'x', b, '')).toThrow('handtekening')
  })

  it('rare bewaarde gegevens worden een geldige opstelling', () => {
    expect(leesTestStand(null)).toBeUndefined()
    expect(leesTestStand({ home: { spelers: [{ k: 1, nr: 1 }], veld: [9] }, wissels: [{ side: 'home', uit: 1 }, 3], tekens: { scheidsrechter: { beeld: 'javascript:1' } } })).toEqual(startStand())
    const s = zetVeld(zetSpeler(startStand(), 'home', { nr: 9, naam: 'Noor' }), 'home', [6, 2, 3, 4], nu)
    expect(leesTestStand(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })

  it('blijven bewaard naast het gewone doelpunt, dat zelf anoniem blijft', () => {
    const s = readSimpleScore({ simpleScore: { goals: [{ side: 'home', points: 2, half: 1, clock: 5, ts: 1, test: 3 }, { side: 'home', points: 1, half: 1, clock: 6, ts: 2, test: 'x' }], crosses: {} } })
    expect(s.goals.map((g) => g.test)).toEqual([3, undefined])
    expect(s.goals[0]).not.toHaveProperty('scorerName')
    expect(testData(s).doelen).toEqual([{ side: 'home', k: 3, punten: 2, half: 1, clock: 5, ts: 1 }])
    expect(readSimpleScore({ simpleScore: { goals: [], crosses: {} } })).toEqual({ goals: [], crosses: { home: 0, away: 0 } })
  })

  it('verloop in volgorde, met de naam die er nu staat', () => {
    const stand = zetSpeler(zetVeld(startStand(), 'home', [5, 2, 3, 4], nu), 'home', { k: 5, nr: 5, naam: 'Els' })
    expect(testVerloop({ stand, doelen: [{ side: 'home', k: 5, punten: 2, half: 1, clock: 90, ts: nu.ts + 1 }] }).map((r) => r.tekst)).toEqual(['Anna → Els', 'Els'])
    expect(testId('away', 2)).not.toBe(testId('home', 2))
  })

  it('het recht geeft een ingang in het menu', () => {
    const taken = platformBlokken({ id: 1, roles: ['viewer'] }, ['testspelers']).find((b) => b.key === 'taken')
    expect(taken?.groepen[0]?.items.map((i) => i.href)).toEqual(['/scorekeeper'])
    expect(platformBlokken({ id: 1, roles: ['viewer'] }).some((b) => b.key === 'taken')).toBe(false)
  })
})
