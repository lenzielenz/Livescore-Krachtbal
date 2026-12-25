import { describe, expect, it } from 'vitest'

import { beoordeel, type PlanWedstrijd } from '@/lib/scheidsrechter-planning'
import { gemiddelde, leesLoopbaan, leesScores, lidInOrde, srBeletsel, srFase, weigering } from '@/lib/sr-loopbaan'

const ok = { op: '2026-09-01T10:00:00Z', geslaagd: true, score: 80, door: 'x' }
const start = { gestart: '2026-08-01T10:00:00Z' }

describe('loopbaan van een scheidsrechter', () => {
  it('gaat van theorie over praktijk en stage naar het brevet', () => {
    expect(srFase(leesLoopbaan(start), 0)).toBe('theorie')
    expect(srFase(leesLoopbaan({ ...start, theorie: { ...ok, geslaagd: false } }), 0)).toBe('theorie')
    expect(srFase(leesLoopbaan({ ...start, theorie: ok }), 5)).toBe('praktijk')
    const l = leesLoopbaan({ ...start, theorie: ok, praktijk: ok, stageDoel: 2 })
    expect([0, 1, 2].map((n) => srFase(l, n))).toEqual(['stage', 'stage', 'toekennen'])
    expect(srFase({ ...l, brevetOp: '2026-12-01T10:00:00Z' }, 2)).toBe('brevet')
  })
  it('laat wie al floot voor het platform er was zijn brevet houden', () => {
    expect(srFase(null, 0)).toBe('brevet')
    expect(srFase(leesLoopbaan({ inactief: false }), 0)).toBe('brevet')
  })
  it('laat een stagiair fluiten, maar niet zonder examen, zonder vergunning of als hij inactief is', () => {
    const l = leesLoopbaan({ ...start, theorie: ok, praktijk: ok })
    expect(srBeletsel(l, 0, true)).toBeNull()
    expect(srBeletsel(leesLoopbaan({ ...start, theorie: ok }), 0, true)).toBe('nog geen examen')
    expect(srBeletsel(null, 0, false)).toBe('geen vergunning')
    expect(srBeletsel(null, 0, null)).toBeNull()
    expect(srBeletsel({ ...l, inactief: true }, 0, true)).toBe('inactief')
  })
  it('zet dat beletsel bij het verdelen op kan niet', () => {
    const w: PlanWedstrijd = { matchId: 1, dag: '2027-01-09', aftrap: Date.parse('2027-01-09T13:00:00Z'), clubs: [1, 2], scheidsrechter: null }
    expect(beoordeel(w, { id: 9, naam: 'K', beletsel: 'nog geen examen' }, [])).toEqual({ stand: 'nee', redenen: ['nog geen examen'] })
    expect(beoordeel(w, { id: 9, naam: 'K', stage: true }, []).stand).toBe('onbekend')
  })
  it('kent de vergunning van een speler en van een gewoon lid', () => {
    expect(lidInOrde(null)).toBeNull()
    expect(lidInOrde({ soortLid: 'speler', vergunningsstatus: 'geldig' })).toBe(true)
    expect(lidInOrde({ soortLid: 'speler', vergunningsstatus: 'aangevraagd' })).toBe(false)
    expect(lidInOrde({ soortLid: 'lid', vergunningsstatus: 'geen', registratieStatus: 'goedgekeurd' })).toBe(true)
    expect(lidInOrde({ soortLid: 'lid', actief: false })).toBe(false)
  })
  it('vraagt vijf cijfers van 1 tot 5', () => {
    const s = { regels: 4, plaats: 3, gezag: 5, contact: 4, blad: 5 }
    expect(leesScores(s)).toEqual(s)
    expect(gemiddelde(s)).toBe(4.2)
    expect(leesScores({ ...s, blad: 6 })).toBeNull()
    expect(leesScores({ regels: 4 })).toBeNull()
  })
  it('telt meer dan de helft neen pas vanaf vier oproepen', () => {
    const d = (ja: boolean, nee: boolean) => ({ ja, nee })
    expect(weigering([d(false, true), d(false, true)]).teVeel).toBe(false)
    expect(weigering([d(false, true), d(false, true), d(false, true), d(true, true)])).toEqual({ ja: 1, nee: 3, teVeel: true })
    expect(weigering([d(false, true), d(false, true), d(true, false), d(true, false)]).teVeel).toBe(false)
  })
})
