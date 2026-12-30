import { describe, expect, it } from 'vitest'

import { draden, hoeLang, stroom, telling } from '@/lib/supporters'

const b = (id: number, at: number, replyTo: number | null = null) => ({ id, name: `S${id}`, text: 'Komaan!', at, replyTo })

describe('supporters bij een wedstrijd', () => {
  it('antwoorden hangen onder hun bericht, en een vers antwoord haalt de draad naar boven', () => {
    const d = draden([b(1, 10), b(2, 20), b(3, 30, 1), b(4, 25, 1)])
    expect(d.map((x) => x.bericht.id)).toEqual([1, 2])
    expect(d[0].antwoorden.map((x) => x.id)).toEqual([4, 3])
  })
  it('een antwoord op een verwijderd bericht staat los', () => {
    expect(draden([b(3, 30, 1)]).map((x) => x.bericht.id)).toEqual([3])
  })
  it('berichten en foto’s door elkaar, het nieuwste eerst', () => {
    expect(stroom([b(1, 10), b(2, 30)], [{ id: 9, url: '/x', authorName: 'A', at: 20 }]).map((x) => x.sleutel)).toEqual(['b2', 'f9', 'b1'])
  })
  it('hoe lang geleden', () => {
    const uur = () => '14:21'
    expect(hoeLang(0, null, uur)).toBe('14:21')
    expect(hoeLang(0, 30_000, uur)).toBe('nu')
    expect(hoeLang(0, 5 * 60_000, uur)).toBe('5 min')
    expect(hoeLang(0, 90 * 60_000, uur)).toBe('14:21')
  })
  it('nullen vallen weg', () => {
    expect(telling(1, 4, 0)).toBe('1 reactie · 4 berichten')
    expect(telling(0, 0, 0)).toBe('')
  })
})
