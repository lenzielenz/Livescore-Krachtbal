import { describe, expect, it } from 'vitest'

import { actiefItem } from '@/lib/federatie-nav'
import { platformBlokken, platformMenu, platformRol, snelItems, takenBronnen } from '@/lib/platform-nav'

const blokken = (u: unknown, f: string[] = []) => platformBlokken(u, f).map((b) => b.key)
const items = (u: unknown, f: string[] = []) => platformMenu(platformBlokken(u, f)).flatMap((g) => g.items)

const supporter = { id: 1, roles: ['scorekeeper'] }
const speler = { id: 2, roles: ['club-lid'], club: 1, player: 7 }
const sr = { id: 3, roles: ['scheidsrechter'], official: 4 }
const beheerder = { id: 4, roles: ['club-beheerder'], club: 1 }
const alles = { id: 5, roles: ['federatie', 'scheidsrechter'], club: 1, official: 4 }
const admin = { id: 6, roles: ['admin'] }

describe('platform: wie krijgt welke blokken', () => {
  it('elk recht voegt een blok toe', () => {
    expect(blokken(null)).toEqual([])
    expect(blokken(supporter)).toEqual(['jij'])
    expect(blokken(speler)).toEqual(['jij'])
    expect(blokken(sr)).toEqual(['jij', 'scheidsrechter'])
    expect(blokken(beheerder)).toEqual(['jij', 'club'])
    expect(blokken({ ...beheerder, roles: ['club-beheerder', 'scheidsrechter'] })).toEqual(['jij', 'scheidsrechter', 'club'])
    expect(blokken(alles)).toEqual(['jij', 'scheidsrechter', 'club', 'federatie'])
  })

  it('coach én scheidsrechter: beide lijstjes, elk kort', () => {
    const b = platformBlokken({ id: 9, roles: ['scheidsrechter'], club: 1, official: 4, clubFuncties: ['coach'] })
    expect(b.map((x) => x.titel)).toEqual(['Voor jou', 'Scheidsrechter', 'Mijn ploeg'])
    expect(b[2]!.groepen).toHaveLength(1)
    expect(b[2]!.href).toBe('/club?tab=wedstrijden')
  })

  it('wat je al had, blijft op dezelfde plaats staan als er een recht bijkomt', () => {
    const voor = items(supporter).map((i) => i.key)
    for (const u of [sr, beheerder, alles]) expect(items(u).slice(0, voor.length).map((i) => i.key)).toEqual(voor)
  })

  it('een admin die niet fluit en geen club heeft, krijgt die blokken niet', () => {
    expect(blokken(admin)).toEqual(['jij', 'federatie'])
  })

  it('een dossier zonder de rol geeft geen scheidsrechtersblok: het portaal zou weigeren', () => {
    expect(blokken({ ...supporter, official: 4 })).toEqual(['jij'])
    expect(blokken({ ...admin, official: 4 })).toEqual(['jij', 'scheidsrechter', 'federatie'])
  })

  it('een gewone supporter ziet niets van club of federatie', () => {
    expect(items(supporter).some((i) => /^\/(beheer|federatie|club|scheidsrechter|admin)/.test(i.href))).toBe(false)
  })

  it('een losse functie geeft precies dat ene scherm', () => {
    const b = platformBlokken(sr, ['beheer/scheidsrechters', 'bestaat-niet'])
    expect(b.map((x) => x.key)).toEqual(['jij', 'scheidsrechter', 'taken'])
    expect(b[2].groepen[0].items.map((i) => i.href)).toEqual(['/beheer/scheidsrechters'])
    // Heeft de club dat scherm al, dan staat het er geen tweede keer.
    expect(blokken(beheerder, ['kantine'])).toEqual(['jij', 'club'])
  })

  it('speler en ouder vinden hun ledenfiches', () => {
    expect(items({ ...speler, kinderen: [{ id: 9, name: 'Noor' }, 7] }).filter((i) => i.href.startsWith('/lid/')).map((i) => [i.label, i.href])).toEqual([
      ['Mijn ledenfiche', '/lid/7'],
      ['Fiche Noor', '/lid/9'],
    ])
  })
})

describe('platform: het menu', () => {
  it('unieke sleutels en geen enkel scherm dubbel, ook met alle blokken samen', () => {
    for (const u of [supporter, speler, sr, beheerder, alles, admin]) {
      const lijst = items(u)
      expect(new Set(lijst.map((i) => i.key)).size).toBe(lijst.length)
      expect(new Set(lijst.map((i) => i.href)).size).toBe(lijst.length)
      const groepen = platformMenu(platformBlokken(u)).map((g) => g.key)
      expect(new Set(groepen).size).toBe(groepen.length)
    }
  })

  it('licht het juiste item op, ook per tabblad van het scheidsrechtersportaal', () => {
    const m = platformMenu(platformBlokken(alles))
    expect(actiefItem(m, '/hub')?.key).toBe('start')
    expect(actiefItem(m, '/scheidsrechter/portaal')?.key).toBe('sr-wedstrijden')
    expect(actiefItem(m, '/scheidsrechter/portaal', 'tab=beschikbaar')?.key).toBe('sr-beschikbaar')
    expect(actiefItem(m, '/beheer/scheidsrechters')?.key).toBe('scheidsrechters')
  })

  it('rolnaam en tellers volgen de rechten', () => {
    expect([supporter, speler, sr, beheerder, alles, admin].map((u) => platformRol(u, platformBlokken(u)))).toEqual(['Supporter', 'Speler', 'Scheidsrechter', 'Clubbeheerder', 'Federatie', 'Beheerder'])
    expect(takenBronnen(supporter, platformBlokken(supporter))).toEqual([])
    expect(takenBronnen(beheerder, platformBlokken(beheerder))).toEqual(['/api/club/taken'])
    expect(takenBronnen(alles, platformBlokken(alles))).toEqual(['/api/federatie/taken'])
  })

  it('elke snelkoppeling op de startpagina bestaat ook in het menu', () => {
    const tel = Object.fromEntries(platformBlokken(alles).map((b) => [b.key, snelItems(b).length]))
    expect(tel).toEqual({ jij: 4, scheidsrechter: 4, club: 4, federatie: 4 })
  })

  it('de federatie met een eigen club ziet geen schermen die enkel voor de staf opengaan', () => {
    const hrefs = (u: unknown) => platformBlokken(u).flatMap((b) => b.groepen.flatMap((g) => g.items.map((i) => i.href)))
    for (const h of ['/club/lidgeld', '/club/verlengen', '/club/nieuwe-leden', '/club/verplaatsen']) {
      expect(hrefs({ id: 1, roles: ['federatie'], club: 3 })).not.toContain(h)
      expect(hrefs({ id: 1, roles: ['federatie', 'club-medewerker'], club: 3 })).toContain(h)
      expect(hrefs({ id: 1, roles: ['admin'], club: 3 })).not.toContain(h)
    }
  })
})
