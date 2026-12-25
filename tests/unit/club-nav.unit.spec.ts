// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TEGELS } from '@/app/(frontend)/club/ClubMenu'
import { CLUB_NAV, clubNavVoor, clubRolLabel, clubShellRechten } from '@/lib/club-nav'
import { actiefItem, groepVan, tellersPerItem, zoekItems } from '@/lib/federatie-nav'

const alleItems = CLUB_NAV.flatMap((g) => g.items)
const sleutels = (r: Parameters<typeof clubNavVoor>[0]) => clubNavVoor(r).flatMap((g) => g.items.map((i) => i.key))

const beheerder = { roles: ['club-beheerder'], club: 1 }
const medewerker = { roles: ['club-medewerker'], club: 1 }
const coach = { roles: ['club-lid'], club: 1, clubFuncties: ['coach', 'speler'], functieTeams: [10] }
const trainer = { roles: ['club-lid'], club: 1, clubFuncties: ['trainer'] }
const jeugd = { roles: ['club-lid'], club: 1, clubFuncties: ['jeugdverantwoordelijke'] }

describe('club-nav: de indeling van het clubplatform', () => {
  it('sleutels en paden zijn uniek, en elk pad is een interne route', () => {
    expect(new Set(alleItems.map((i) => i.key)).size).toBe(alleItems.length)
    expect(new Set(alleItems.map((i) => i.href)).size).toBe(alleItems.length)
    for (const i of alleItems) expect(i.href, i.key).toMatch(/^\/[a-z]/)
  })

  it('verliest geen enkele tegel van "Mijn club": in het platform verdwijnen de tegels, de zijbalk neemt over', () => {
    const inNav = new Set(alleItems.map((i) => i.href))
    expect(TEGELS.map((t) => t.href).filter((h) => !inNav.has(h))).toEqual([])
  })

  it('een tegel die enkel voor de staf is, is ook in de zijbalk enkel voor de staf', () => {
    const coachZiet = new Set(clubNavVoor(clubShellRechten(coach)!).flatMap((g) => g.items.map((i) => i.href)))
    for (const t of TEGELS.filter((x) => x.staf || x.beheerder)) expect(coachZiet.has(t.href), t.href).toBe(false)
  })

  it('geeft elk item een tooltip en een icoon', () => {
    for (const i of alleItems) {
      expect(i.hint.length, i.key).toBeGreaterThan(10)
      expect(i.icon, i.key).toBeTruthy()
    }
  })
})

describe('club-nav: wie krijgt het platform', () => {
  it('clubstaf en ploegfuncties wel', () => {
    for (const u of [beheerder, medewerker, coach, trainer, jeugd]) expect(clubShellRechten(u), JSON.stringify(u)).not.toBeNull()
  })

  it('een gewoon lid of een speler niet: die zien de site zoals ze is', () => {
    expect(clubShellRechten({ roles: ['club-lid'], club: 1 })).toBeNull()
    expect(clubShellRechten({ roles: ['club-lid'], club: 1, clubFuncties: ['speler', 'lid'] })).toBeNull()
    expect(clubShellRechten({ roles: ['scorekeeper'] })).toBeNull()
    expect(clubShellRechten(null)).toBeNull()
  })

  it('zonder club geen clubplatform, ook niet als clubbeheerder', () => {
    expect(clubShellRechten({ roles: ['club-beheerder'], club: null })).toBeNull()
  })

  it('federatie en admin krijgen het federatieplatform, nooit dit', () => {
    expect(clubShellRechten({ roles: ['federatie'], club: 1 })).toBeNull()
    expect(clubShellRechten({ roles: ['admin', 'club-beheerder'], club: 1 })).toBeNull()
  })

  it('het label onderaan de zijbalk volgt de rol, anders de functies', () => {
    expect(clubRolLabel(beheerder)).toBe('Clubbeheerder')
    expect(clubRolLabel(medewerker)).toBe('Clubmedewerker')
    expect(clubRolLabel(coach)).toBe('Coach')
    expect(clubRolLabel({ roles: ['club-lid'], club: 1, clubFuncties: ['coach', 'trainer'] })).toBe('Coach · Trainer')
  })
})

describe('club-nav: wie wat ziet', () => {
  it('de clubbeheerder ziet alles, ook coaches & trainers aanstellen', () => {
    expect(sleutels(clubShellRechten(beheerder)!)).toEqual(alleItems.map((i) => i.key))
  })

  it('een medewerker ziet alles behalve de rollen en functies', () => {
    const k = sleutels(clubShellRechten(medewerker)!)
    expect(k).not.toContain('staf')
    expect(k).toContain('leden')
    expect(k).toContain('facturen')
  })

  it('een coach ziet zijn ploeg, wedstrijden, training en de clubpagina’s voor iedereen — geen ledenbeheer en geen geld', () => {
    const groepen = clubNavVoor(clubShellRechten(coach)!)
    const k = groepen.flatMap((g) => g.items.map((i) => i.key))
    expect(k).toEqual(expect.arrayContaining(['dashboard', 'wedstrijden', 'bladen', 'training', 'aanwezigheid', 'seizoen', 'referendum']))
    for (const verboden of ['leden', 'lid-toevoegen', 'staf', 'facturen', 'boetes', 'geld', 'inschrijving', 'veldscherm']) expect(k).not.toContain(verboden)
    // Van "Leden & ploegen" enkel zijn ploeg; lege groepen verdwijnen: een coach heeft geen groep "Geld".
    expect(groepen.find((g) => g.key === 'leden')?.items.map((i) => i.key)).toEqual(['ploegen'])
    expect(groepen.map((g) => g.key)).toEqual(['overzicht', 'wedstrijden', 'leden', 'training', 'club'])
  })

  it('zonder trainingsrecht geen trainingsluik', () => {
    expect(sleutels({ beheerder: false, staf: true, training: false })).not.toContain('training')
  })

  it('de vlaggen lekken niet naar de zijbalk (die krijgt gewone menu-items)', () => {
    for (const i of clubNavVoor(clubShellRechten(beheerder)!).flatMap((g) => g.items)) {
      expect(Object.keys(i)).not.toContain('staf')
      expect(Object.keys(i)).not.toContain('beheerder')
    }
  })
})

describe('club-nav: welk item oplicht', () => {
  const groepen = clubNavVoor(clubShellRechten(beheerder)!)
  const sleutel = (pad: string, zoek = '') => actiefItem(groepen, pad, zoek)?.key ?? null

  it('een tabblad van /club is een eigen item; zonder tab is het het overzicht', () => {
    expect(sleutel('/club')).toBe('dashboard')
    expect(sleutel('/club', 'tab=wedstrijden')).toBe('wedstrijden')
    expect(sleutel('/club', 'tab=geld')).toBe('geld')
    expect(sleutel('/club', 'tab=leden&alle=1')).toBe('ploegen')
    expect(sleutel('/club', 'tab=onbekend')).toBe('dashboard')
    expect(sleutel('/club/ploegen')).toBe('ploegen')
  })

  it('subpagina’s horen bij hun eigen item, niet bij het overzicht', () => {
    expect(sleutel('/club/leden')).toBe('leden')
    expect(sleutel('/club/facturen')).toBe('facturen')
    expect(sleutel('/lid/42')).toBe('leden')
    expect(sleutel('/opstelling/7')).toBe('wedstrijden')
    expect(sleutel('/beheer/training/aanwezigheid')).toBe('aanwezigheid')
    expect(sleutel('/beheer/training/plan')).toBe('training')
  })

  it('een pagina buiten het menu licht niets op', () => {
    expect(sleutel('/meldingen')).toBeNull()
  })

  it('de kruimel kent de groep', () => {
    expect(groepVan(groepen, actiefItem(groepen, '/club/boetes'))?.titel).toBe('Geld')
  })

  it('de federatie merkt niets van de querystring: zelfde item als voorheen', () => {
    const fed = [{ key: 'g', titel: 'G', items: [{ key: 'a', label: 'A', hint: 'x', href: '/federatie', icon: 'dashboard' as const }] }]
    expect(actiefItem(fed, '/federatie', 'tab=iets')?.key).toBe('a')
  })
})

describe('club-nav: tellers en zoeken', () => {
  const groepen = clubNavVoor(clubShellRechten(beheerder)!)

  it('de taken van /api/club/taken komen bij het juiste menu-item', () => {
    const t = tellersPerItem(groepen, [
      { href: '/club/leden', aantal: 3 },
      { href: '/club/facturen', aantal: 1 },
      { href: '/ongevallen', aantal: 0 },
    ])
    expect(t).toEqual({ leden: 3, facturen: 1 })
  })

  it('Ctrl+K vindt "coach" bij Coaches & trainers en "qr" bij Facturen', () => {
    expect(zoekItems(groepen, 'coach')[0]?.item.key).toBe('staf')
    expect(zoekItems(groepen, 'qr').map((x) => x.item.key)).toContain('facturen')
  })
})

describe('club-nav: de demo', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('in de demo (ook proefomgeving) blijft alles staan, ook het trainingsluik voor trainers', () => {
    vi.stubEnv('PLATFORM_OMGEVING', 'demo')
    const groepen = clubNavVoor(clubShellRechten(beheerder)!)
    expect(groepen.map((g) => g.key)).toContain('training')
    expect(groepen.flatMap((g) => g.items.map((i) => i.key))).toEqual(alleItems.map((i) => i.key))
  })
})
