import { describe, expect, it } from 'vitest'

import { leesKolommen, verzet, type BordKaart } from '@/lib/bord'
import { catalogus, indeling, leesTegels, standaard, teBewaren, type Wie } from '@/lib/dashboard'
import { platformBlokken } from '@/lib/platform-nav'

const wie = (o: Partial<Wie> = {}): Wie => ({ speelt: false, ingelogd: true, clubstaf: false, borden: [], ...o })
const lid = catalogus(platformBlokken({ id: 1, roles: ['viewer'] }), wie())
const sr = catalogus(platformBlokken({ id: 1, roles: ['scheidsrechter'] }), wie())

describe('eigen dashboard', () => {
  it('biedt enkel aan waar je recht op hebt, elke tegel één keer', () => {
    expect(lid.some((t) => t.k === 'fluiten' || t.k.startsWith('knop-sr-'))).toBe(false)
    expect(sr.map((t) => t.k)).toEqual(expect.arrayContaining(['fluiten', 'knop-sr-vrij', 'blok-scheidsrechter']))
    const fed = catalogus(platformBlokken({ id: 1, roles: ['admin'], club: 3 }), wie({ clubstaf: true, borden: [{ id: 7, naam: 'Feest' }] }))
    expect(new Set(fed.map((t) => t.k)).size).toBe(fed.length)
    expect(fed.map((t) => t.k)).toEqual(expect.arrayContaining(['bord-7', 'doen-club', 'doen-federatie', 'aanvragen', 'knop-planner']))
  })

  it('kuist op wat binnenkomt: onbekend, dubbel en een maat die niet kan', () => {
    expect(leesTegels([{ k: 'nieuws', g: 's' }, { k: 'nieuws', g: 'm' }, { k: 'fluiten', g: 'm' }, null, { k: 'knop-profiel', g: 'm' }], lid)).toEqual([
      { k: 'nieuws', g: 'l' },
      { k: 'knop-profiel', g: 'm' },
    ])
    expect(leesTegels('x', lid)).toBeNull()
  })

  it('een nieuw recht brengt zijn tegels mee, een weggehaalde tegel blijft weg', () => {
    const bewaard = teBewaren([{ k: 'wedstrijden', g: 'l' }], lid, null)
    expect(indeling(bewaard, lid).tegels).toEqual([{ k: 'wedstrijden', g: 'l' }])
    expect(indeling(bewaard, sr).tegels.map((t) => t.k)).toEqual(['wedstrijden', 'fluiten', 'blok-scheidsrechter'])
    const zonder = teBewaren([{ k: 'wedstrijden', g: 'l' }], sr, bewaard)
    // Even geen scheidsrechter en dan weer wel: wat weg was, blijft weg.
    expect(indeling(teBewaren([{ k: 'wedstrijden', g: 'l' }], lid, zonder), sr).tegels).toHaveLength(1)
  })

  it('zonder eigen keuze de standaard; een lege Start mag ook', () => {
    expect(indeling(null, lid)).toEqual({ tegels: standaard(lid), eigen: false })
    expect(indeling(teBewaren([], lid, null), lid)).toEqual({ tegels: [], eigen: true })
  })
})

describe('kanbanbord', () => {
  const k = (id: number, kolom: string): BordKaart => ({ id, kolom, titel: `k${id}`, wie: null, tegen: null, kleur: null })
  const l = [k(1, 'a'), k(2, 'a'), k(3, 'b')]
  it('verzet een kaart naar een plek of onderaan', () => {
    expect(verzet(l, 3, 'a', 2).map((x) => `${x.id}${x.kolom}`)).toEqual(['1a', '3a', '2a'])
    expect(verzet(l, 1, 'a', null).map((x) => x.id)).toEqual([2, 3, 1])
    expect(verzet(l, 9, 'a', null)).toBe(l)
    expect(verzet(l, 1, 'a', 1)).toBe(l)
  })
  it('keurt kolommen na', () => {
    expect(leesKolommen([{ id: 'a', naam: ' Doen ' }])).toEqual([{ id: 'a', naam: 'Doen' }])
    for (const fout of [[], [{ id: 'a', naam: '' }], [{ id: 'a', naam: 'x' }, { id: 'a', naam: 'y' }], [{ id: 'A!', naam: 'x' }], Array(7).fill({ id: 'a', naam: 'x' })]) expect(leesKolommen(fout)).toBeNull()
  })
})
