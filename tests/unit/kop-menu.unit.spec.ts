import { describe, expect, it } from 'vitest'

import { kopMenu } from '@/lib/kop-menu'
import { platformBlokken } from '@/lib/platform-nav'

const menu = (u: unknown, f: string[] = []) => kopMenu(u, platformBlokken(u, f))
const kort = (u: unknown, f: string[] = []) => menu(u, f).blokken.map((b) => [b.key, b.items.length])

const supporter = { id: 1, name: 'Sam Supporter', roles: ['scorekeeper'] }
const speler = { id: 2, roles: ['club-lid'], club: 1, team: 5, player: 7, kinderen: [{ id: 9, name: 'Noor' }] }
const sr = { id: 3, roles: ['scheidsrechter'], official: 4 }
const beheerder = { id: 4, roles: ['club-beheerder'], club: 1 }
const alles = { id: 5, roles: ['federatie', 'scheidsrechter'], club: 1, official: 4 }

describe('Meer-menu van wie ingelogd is', () => {
  it('eerst je status, dan jijzelf', () => {
    expect(kort(supporter)).toEqual([['jij', 3]])
    expect(kort(sr)).toEqual([['scheidsrechter', 6], ['jij', 3]])
    expect(kort(beheerder)).toEqual([['club', 6], ['jij', 3]])
    expect(kort(alles)).toEqual([['federatie', 4], ['club', 4], ['scheidsrechter', 4], ['jij', 3]])
    expect(kort(supporter, ['beheer/scheidsrechters'])).toEqual([['taken', 1], ['jij', 3]])
  })

  it('een speler en ouder vindt zijn ploeg, club en fiches', () => {
    expect(menu(speler).blokken[0].items.map((i) => i.href)).toEqual(['/ploegen/5', '/clubs/1', '/berichten', '/lid/7', '/ontwikkeling', '/lid/9'])
  })

  it('geen ingang die iemand niet mag zien, en niets dubbel', () => {
    for (const u of [supporter, speler, sr, beheerder, alles]) {
      const mag = new Set(platformBlokken(u).flatMap((b) => b.groepen.flatMap((g) => g.items.map((i) => i.href))))
      const hrefs = menu(u).blokken.flatMap((b) => b.items.map((i) => i.href))
      expect(hrefs.filter((h) => !mag.has(h) && !/^\/((ploegen|clubs)\/\d+|pronostiek)$/.test(h))).toEqual([])
      expect(new Set(hrefs).size).toBe(hrefs.length)
    }
  })

  it('de badges zijn een extra: niet in dit menu', () => {
    for (const u of [supporter, speler, sr, beheerder, alles]) expect(menu(u).blokken.flatMap((b) => b.items.map((i) => i.key))).not.toContain('badges')
  })

  it('naam en rol', () => {
    expect([menu(supporter).naam, menu(supporter).rol]).toEqual(['Sam Supporter', 'Supporter'])
    expect(menu({ ...beheerder, email: 'an@club.be' }).naam).toBe('an')
  })
})
