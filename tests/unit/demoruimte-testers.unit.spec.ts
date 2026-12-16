import { describe, expect, it } from 'vitest'

import { clubShellRechten } from '@/lib/club-nav'
import { isDemoAccount, isTesterAccount, loginNaarEmail, PROEF_DOMEIN, TESTER_ROLLEN } from '@/lib/demoruimte/rollen'
import { testerRolVan } from '@/lib/demoruimte/testers'

// Eigen testaccounts in de proefomgeving: loginnaam → …@proef.krachtbal.be, herkenbaar als tester (niet als
// demo-account en niet als "echt" account), en de rol is af te lezen uit de gewone gebruikersvelden.

describe('loginnaam van een testaccount', () => {
  it('maakt een veilig adres op het proefdomein', () => {
    expect(loginNaarEmail('jan.sintmichiels')).toBe(`jan.sintmichiels@${PROEF_DOMEIN}`)
    expect(loginNaarEmail('  Jan Van Damme ')).toBe(`jan.van.damme@${PROEF_DOMEIN}`)
    expect(loginNaarEmail('Élise_Ghéquière')).toBe(`elise.ghequiere@${PROEF_DOMEIN}`)
    expect(loginNaarEmail(`Kim@${PROEF_DOMEIN}`)).toBe(`kim@${PROEF_DOMEIN}`)
  })

  it('weigert te korte, te lange of lege namen', () => {
    expect(loginNaarEmail('ab')).toBeNull()
    expect(loginNaarEmail('...')).toBeNull()
    expect(loginNaarEmail('x'.repeat(41))).toBeNull()
    expect(loginNaarEmail(42)).toBeNull()
    expect(loginNaarEmail(null)).toBeNull()
  })

  it('een echt e-mailadres is geen loginnaam', () => {
    expect(loginNaarEmail('jan@gmail.com')).toBeNull()
    expect(loginNaarEmail('jan@proef.krachtbal.be.evil.com')).toBeNull()
  })

  it('tester ≠ demo-account', () => {
    expect(isTesterAccount(`jan@${PROEF_DOMEIN}`)).toBe(true)
    expect(isDemoAccount(`jan@${PROEF_DOMEIN}`)).toBe(false)
    expect(isTesterAccount('demo-coach@demo.krachtbal.be')).toBe(false)
    expect(isTesterAccount('jan@voorbeeld.be')).toBe(false)
  })
})

describe('rol van een testaccount', () => {
  it('leest de rol af uit rollen en clubfuncties', () => {
    expect(testerRolVan({ roles: ['federatie'] })).toBe('federatie')
    expect(testerRolVan({ roles: ['club-beheerder'] })).toBe('clubbeheerder')
    expect(testerRolVan({ roles: ['club-medewerker'] })).toBe('clubmedewerker')
    expect(testerRolVan({ roles: ['scheidsrechter'] })).toBe('scheidsrechter')
    expect(testerRolVan({ roles: ['club-lid'], clubFuncties: ['coach'] })).toBe('coach')
    expect(testerRolVan({ roles: ['club-lid'], clubFuncties: ['trainer'] })).toBe('trainer')
    expect(testerRolVan({ roles: ['viewer'] })).toBeNull()
  })

  it('elke clubrol krijgt het clubplatform', () => {
    const velden: Record<string, Record<string, unknown>> = {
      clubbeheerder: { roles: ['club-beheerder'], club: 1 },
      clubmedewerker: { roles: ['club-medewerker'], club: 1 },
      coach: { roles: ['club-lid'], club: 1, clubFuncties: ['coach'], functieTeams: [3] },
      trainer: { roles: ['club-lid'], club: 1, clubFuncties: ['trainer'], functieTeams: [3] },
    }
    for (const r of TESTER_ROLLEN.filter((x) => x.club)) {
      expect(clubShellRechten({ id: 9, ...velden[r.sleutel] } as never), r.sleutel).not.toBeNull()
    }
  })
})
