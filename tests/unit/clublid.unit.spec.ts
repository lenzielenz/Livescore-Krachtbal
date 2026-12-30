import { describe, expect, it } from 'vitest'

import { isLid, kentDeClub, type UserRole } from '@/lib/access'
import { lidVanGekozenClub, rollenMetClub } from '@/lib/clublid'
import { alsVersLid, zoalsBekeken } from '@/lib/kijkmodus'

const haak = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
  lidVanGekozenClub({ data, originalDoc, operation: originalDoc ? 'update' : 'create' } as never) as Record<string, unknown>

describe('wie een club koos, is er lid van', () => {
  it('de rol volgt de club, zwaardere rollen blijven', () => {
    const met = (...r: UserRole[]) => rollenMetClub(r, true)
    expect(met('viewer')).toEqual(['club-lid'])
    expect(met('scorekeeper')).toEqual(['scorekeeper', 'club-lid'])
    expect(met('scheidsrechter', 'club-lid')).toEqual(['scheidsrechter', 'club-lid'])
    expect(met('club-beheerder')).toEqual(['club-beheerder'])
    expect(met('admin', 'club-lid')).toEqual(['admin'])
    expect(rollenMetClub(['club-lid'], false)).toEqual(['viewer'])
    expect(rollenMetClub(['scorekeeper', 'club-lid'], false)).toEqual(['scorekeeper'])
  })

  it('bij het aanmaken, bij het kiezen en bij het weghalen van de club', () => {
    expect(haak({ roles: ['viewer'], club: 3 }).roles).toEqual(['club-lid'])
    expect(haak({ club: 3 }, { roles: ['scorekeeper'], club: null }).roles).toEqual(['scorekeeper', 'club-lid'])
    expect(haak({ club: null }, { roles: ['club-lid'], club: 3 }).roles).toEqual(['viewer'])
    expect(haak({ name: 'An' }, { roles: ['club-lid'], club: { id: 3 } }).roles).toEqual(['club-lid'])
  })

  it('een functie verhuist niet mee naar een andere club', () => {
    const coach = { roles: ['club-lid'], club: 3, clubFuncties: ['coach'], functieTeams: [10] }
    expect(haak({ club: 4 }, coach)).toMatchObject({ clubFuncties: [], functieTeams: [] })
    // Payload vult bij een wijziging de oude waarden aan.
    expect(haak({ ...coach, club: 4 }, coach)).toMatchObject({ clubFuncties: [], functieTeams: [] })
    expect(haak({ club: 4, clubFuncties: ['trainer'], functieTeams: [20] }, coach)).toMatchObject({ clubFuncties: ['trainer'], functieTeams: [20] })
    expect(haak({ ...coach, club: 4, functieTeams: [20] }, coach)).toMatchObject({ clubFuncties: ['coach'], functieTeams: [20] })
    expect(haak({ ...coach, name: 'An' }, coach)).toMatchObject({ clubFuncties: ['coach'], functieTeams: [10] })
  })

  it('een club kiezen is genoeg om lid te zijn, niet om gegevens te zien', () => {
    expect([isLid({ roles: ['club-lid'], club: 3 }), isLid({ roles: ['viewer'] })]).toEqual([true, false])
    expect(kentDeClub({ roles: ['club-lid'], club: 3 })).toBe(false)
    expect(kentDeClub({ roles: ['club-lid'], club: 3, player: 7 })).toBe(true)
    expect(kentDeClub({ roles: ['club-lid'], club: 3, kinderen: [9] })).toBe(true)
    expect(kentDeClub({ roles: ['viewer'], player: 7 })).toBe(false)
  })

  it('kijkmodus: gewoon lid van de eigen club, zonder functies', () => {
    expect(alsVersLid({ id: 1, roles: ['admin'], club: 3, clubFuncties: ['coach'], functieTeams: [10] })).toMatchObject({ roles: ['scorekeeper', 'club-lid'], club: 3, clubFuncties: [], functieTeams: [] })
    expect(alsVersLid({ id: 1, roles: ['admin'], club: null })).toMatchObject({ roles: ['scorekeeper'], club: null })
    const vraag = (cookie: string) => zoalsBekeken({ id: 1, roles: ['admin'], club: 3 }, new Request('http://x', { headers: { cookie } })).roles
    expect([vraag('a=b; kb-kijkmodus=1'), vraag('kb-kijkmodus=0; a=1'), vraag('')]).toEqual([['scorekeeper', 'club-lid'], ['admin'], ['admin']])
  })
})
