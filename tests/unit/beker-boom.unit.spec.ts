import { describe, it, expect } from 'vitest'

import { leidBoomAf, voorgiftUitCodes, type EchteBekerMatch } from '@/lib/beker-boom'
import { parseBoomBbox, type BoomDef, type BoomPloeg } from '@/lib/beker-boom-pdf'

// Kleine boom: 4 vakken in ronde 1 (1/4), 2 halve finales, finale.
//   1/4 #1  A (2NH) – B (1NH)        1/4 #2  C (1NH) vrij
//   1/4 #3  D (1NH) – E (1NH)        1/4 #4  (leeg)
const p = (naam: string, code = '1NH'): BoomPloeg => ({ naam, code, voorgift: 0 })
const vak = (plaats: number, thuis: BoomPloeg | null, uit: BoomPloeg | null) => ({ plaats, thuis, uit, vrij: !(thuis && uit), datum: null, uur: null, terrein: null })
const def: BoomDef = {
  titel: 'test',
  rondes: [
    { ronde: '1/4', vakken: [vak(1, p('A', '2NH'), p('B')), vak(2, p('C'), null), vak(3, p('D'), p('E')), vak(4, null, null)] },
    { ronde: '1/2', vakken: [vak(1, null, null), vak(2, null, null)] },
    { ronde: 'finale', vakken: [vak(1, null, null)] },
  ],
}
const ids: Record<string, number> = { A: 1, B: 2, C: 3, D: 4, E: 5 }
const zoek = (x: BoomPloeg) => ids[x.naam] ?? null
const m = (id: number, ronde: string, thuisId: number, uitId: number, extra: Partial<EchteBekerMatch> = {}): EchteBekerMatch => ({
  id, ronde, thuisId, uitId, status: 'scheduled', score: null, datum: '2027-02-13T19:00:00.000Z', zonderVoorgift: true, ...extra,
})

describe('leidBoomAf', () => {
  it('bye schuift door, leeg vak geeft de tegenpartij vrij, onbekend = kandidaten', () => {
    const b = leidBoomAf(def, [], zoek)
    const [kw, hf] = b.rondes
    expect(kw.vakken[1].status).toBe('vrij')
    expect(kw.vakken[1].winnaar).toBe('thuis')
    expect(kw.vakken[3].status).toBe('leeg')
    expect(hf.vakken[0].uit?.naam).toBe('C')
    expect(hf.vakken[0].thuis).toBeNull()
    expect(hf.vakken[0].kandidaten.thuis).toEqual(['A', 'B'])
    expect(hf.vakken[0].status).toBe('wacht')
    // Tweede halve finale: winnaar D/E tegen niemand → wacht nog op D–E
    expect(hf.vakken[1].status).toBe('vrij')
    expect(hf.vakken[1].winnaar).toBeNull()
  })

  it('uitslag in livescore + voorgift bepaalt wie doorgaat', () => {
    // A (2NH) krijgt +3 tegen B (1NH): 20–22 op het bord = 23–22 → A door.
    const b = leidBoomAf(def, [m(10, '1/4', 1, 2, { status: 'finished', score: { thuis: 20, uit: 22 } })], zoek)
    expect(b.rondes[0].vakken[0].voorgift).toEqual({ thuis: 3, uit: 0 })
    expect(b.rondes[0].vakken[0].winnaar).toBe('thuis')
    expect(b.rondes[1].vakken[0].thuis?.naam).toBe('A')
    expect(b.rondes[1].vakken[0].status).toBe('te_spelen')
  })

  it('een uitslag van de federatie (al met voorgift) nemen we zoals ze is', () => {
    const b = leidBoomAf(def, [m(10, '1/4', 1, 2, { status: 'finished', score: { thuis: 20, uit: 22 }, zonderVoorgift: false })], zoek)
    expect(b.rondes[0].vakken[0].winnaar).toBe('uit')
  })

  it('een latere ronde verraadt de winnaar, ook met thuis/uit omgedraaid', () => {
    // Halve finale C – B staat al gepland (C thuis): dan won B zijn kwartfinale.
    const b = leidBoomAf(def, [m(20, '1/2', 3, 2)], zoek)
    expect(b.rondes[0].vakken[0].winnaar).toBe('uit')
    const hf = b.rondes[1].vakken[0]
    expect(hf.thuis?.naam).toBe('B')
    expect(hf.uit?.naam).toBe('C')
    expect(hf.matchId).toBe(20)
  })

  it('live-stand verschijnt in het juiste vak, en de finale geeft de kampioen', () => {
    const echte = [
      m(10, '1/4', 1, 2, { status: 'finished', score: { thuis: 30, uit: 10 } }),
      m(11, '1/4', 4, 5, { status: 'finished', score: { thuis: 30, uit: 10 } }),
      m(20, '1/2', 1, 3, { status: 'finished', score: { thuis: 25, uit: 10 } }),
      m(30, 'finale', 4, 1, { status: 'live', score: { thuis: 4, uit: 2 } }),
    ]
    let b = leidBoomAf(def, echte, zoek)
    const f = b.rondes[2].vakken[0]
    expect(f.status).toBe('live')
    expect(f.thuis?.naam).toBe('A')
    expect(f.score).toEqual({ thuis: 2, uit: 4 })
    expect(b.kampioen).toBeNull()
    echte[3] = { ...echte[3], status: 'finished', score: { thuis: 30, uit: 20 } }
    b = leidBoomAf(def, echte, zoek)
    expect(b.kampioen?.naam).toBe('D')
  })

  it('voorgift: 3 per reeksverschil, max 6, enkel senioren', () => {
    expect(voorgiftUitCodes('REGD', 'LD')).toEqual({ thuis: 3, uit: 0 })
    expect(voorgiftUitCodes('1NH', 'REGH')).toEqual({ thuis: 0, uit: 6 })
    expect(voorgiftUitCodes('U12', 'U12')).toEqual({ thuis: 0, uit: 0 })
  })
})

describe('parseBoomBbox', () => {
  const w = (x: number, y: number, t: string) => `<word xMin="${x}" yMin="${y}" xMax="${x + 10}" yMax="${y + 4}">${t}</word>`
  const bbox = [
    w(280, 61, 'BEKER'), w(300, 61, 'VAN'), w(320, 61, 'BELGIË'),
    // 1/16 vak 1: datum, uur, thuis +3, uit
    w(61, 85, '1/16-finale'), w(117, 85, '1001'), w(61, 91, '19/12/2026'), w(115, 91, '20:00'),
    w(61, 97, 'KBC'), w(70, 97, 'Heist'), w(85, 97, '(2NH)'), w(105, 97, '+3'),
    w(61, 103, 't'), w(64, 103, 'Klaverken'), w(90, 103, '(1NH)'),
    // verborgen label boven vak 2 + vak 2: vrij
    w(61, 115, 'Spook'), w(61, 121, '1/16-finale'), w(61, 133, 'D&amp;W'), w(75, 133, 'Koekelare'), w(100, 133, 'A'), w(108, 133, '(1NH)'), w(118, 133, 'v'),
    // 1/8 vak met neutraal terrein en uur met seconden
    w(154, 103, '1/8-finale'), w(154, 109, '13/02/2027'), w(175, 109, 'KBC'), w(185, 109, 'Male'), w(210, 109, '11:30:00'),
  ].join('\n')
  const d = parseBoomBbox(bbox)

  it('leest vakken op positie, met voorgift, bye en terrein', () => {
    expect(d.titel).toBe('BEKER VAN BELGIË')
    expect(d.rondes.map((r) => r.ronde)).toEqual(['1/16', '1/8'])
    const [v1, v2] = d.rondes[0].vakken
    expect(v1).toMatchObject({ plaats: 1, datum: '2026-12-19', uur: '20:00', vrij: false })
    expect(v1.thuis).toEqual({ naam: 'KBC Heist', code: '2NH', voorgift: 3 })
    expect(v1.uit).toEqual({ naam: 't Klaverken', code: '1NH', voorgift: 0 })
    expect(v2.thuis?.naam).toBe('D&W Koekelare A')
    expect(v2.vrij).toBe(true)
    expect(d.rondes[1].vakken[0]).toMatchObject({ datum: '2027-02-13', uur: '11:30', terrein: 'KBC Male' })
  })
})
