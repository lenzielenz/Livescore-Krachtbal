// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { CLUB_RECHTEN, clubHeeft, clubMet, clubZin, isClubRecht, leesRechten, magInClub, rechtenInMenu, rechtenVan, rechtenVanClub, rechtenZin, schrijfRechten } from '@/lib/club-rechten'

const alle = CLUB_RECHTEN.map((r) => r.key)
const beheerder = { roles: ['club-beheerder'], club: 3 }
const medewerker = { roles: ['club-medewerker'], club: 3 }

describe('rechten in trappen', () => {
  it('leest en schrijft een lijst, altijd in dezelfde volgorde en zonder onzin', () => {
    expect(leesRechten('geld,leden,kassa')).toEqual(['leden', 'geld'])
    expect(leesRechten(['schermen', 'wedstrijden'])).toEqual(['wedstrijden', 'schermen'])
    expect(leesRechten(null)).toEqual([])
    expect(schrijfRechten(['geld', 'leden'])).toBe('leden,geld')
    expect(isClubRecht('leden')).toBe(true)
    expect(isClubRecht('admin')).toBe(false)
  })

  it('de beheerder heeft alles wat zijn club heeft, en niet meer', () => {
    expect(rechtenVan(beheerder)).toEqual(alle)
    const zonderGeld = { ...beheerder, clubUit: ['geld'] }
    expect(magInClub(zonderGeld, 'geld')).toBe(false)
    expect(clubHeeft(zonderGeld, 'geld')).toBe(false)
    expect(rechtenVanClub(zonderGeld)).toEqual(alle.filter((r) => r !== 'geld'))
    expect(clubMet(zonderGeld, 'geld')).toBeNull()
    expect(clubMet(zonderGeld, 'leden')).toBe(3)
  })

  it('een lid heeft enkel wat het kreeg, en verliest wat zijn club verliest', () => {
    expect(rechtenVan({ ...medewerker, clubRechten: 'leden,geld' })).toEqual(['leden', 'geld'])
    expect(rechtenVan({ ...medewerker, clubRechten: 'leden,geld', clubUit: ['leden'] })).toEqual(['geld'])
    // Alles wat hij kreeg, is de club kwijt: dan niets, en zeker niet "geen keuze, dus alles".
    expect(rechtenVan({ ...medewerker, clubRechten: 'leden', clubUit: ['leden'] })).toEqual([])
  })

  it('een medewerker van vroeger, zonder keuze, houdt alles van de club', () => {
    expect(rechtenVan(medewerker)).toEqual(alle)
    expect(rechtenVan({ ...medewerker, clubUit: ['nieuws'] })).toEqual(alle.filter((r) => r !== 'nieuws'))
  })

  it('zonder rol of zonder club: niets, ook niet als er rechten bij staan', () => {
    expect(rechtenVan({ roles: ['club-lid'], club: 3, clubRechten: 'geld' })).toEqual([])
    expect(rechtenVan({ roles: ['viewer'], club: 3 })).toEqual([])
    expect(rechtenVan({ roles: ['club-beheerder'], club: null })).toEqual([])
    expect(rechtenVan(null)).toEqual([])
  })

  it('de federatie met een eigen club ziet er alles van in het menu', () => {
    expect(rechtenInMenu({ roles: ['federatie'], club: 3 })).toEqual(alle)
    expect(rechtenInMenu({ roles: ['federatie'], club: null })).toEqual([])
  })

  it('in woorden', () => {
    expect(rechtenZin([])).toBe('')
    expect(rechtenZin(['geld'])).toBe('Geld')
    expect(rechtenZin(['geld', 'leden', 'nieuws'])).toBe('Leden, geld en nieuws')
    expect(rechtenZin(alle)).toBe('Alles')
    expect(clubZin([])).toBe('Alles')
    expect(clubZin(['geld', 'nieuws'])).toBe('Geen geld en nieuws')
    expect(clubZin(alle.filter((r) => r !== 'leden'))).toBe('Leden')
    expect(clubZin(alle)).toBe('Niets')
  })
})
