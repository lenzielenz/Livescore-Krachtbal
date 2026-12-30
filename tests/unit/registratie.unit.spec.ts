import { describe, expect, it } from 'vitest'

import { playerSelectability } from '@/lib/lineup'
import {
  clubMagBewerken,
  emailVerplicht,
  isSpeelgerechtigd,
  keuringGeldig,
  ontbreektVoorIndienen,
  registratieIcoon,
  volledigeNaam,
} from '@/lib/registratie'

const nu = new Date('2026-10-20T12:00:00Z')
const volledig = {
  voornaam: 'Jan',
  achternaam: 'Peeters',
  birthDate: '2001-03-04',
  geslacht: 'm',
  email: 'jan@voorbeeld.be',
  soortLid: 'speler',
  medischeKeuringOp: '2026-09-01',
  heeftAttest: true,
}

describe('spelersregistratie', () => {
  it('een volledige speler kan ingediend worden', () => {
    expect(ontbreektVoorIndienen(volledig, nu)).toEqual([])
    expect(registratieIcoon(volledig, nu)).toMatchObject({ icoon: '📤', toon: 'todo' })
  })

  it('zegt wat er ontbreekt', () => {
    expect(ontbreektVoorIndienen({ soortLid: 'speler' }, nu)).toEqual([
      'voornaam',
      'naam',
      'geboortedatum',
      'geslacht',
      'keuringsdatum',
      'doktersattest',
    ])
  })

  it('een keuring geldt het competitieseizoen waarin ze valt (1 juli tot 30 juni)', () => {
    expect(keuringGeldig('2026-06-30', nu)).toBe(false) // vorig seizoen
    expect(keuringGeldig('2026-07-01', nu)).toBe(true)
    expect(keuringGeldig('2026-03-01', new Date('2026-06-30T20:00:00Z'))).toBe(true) // 30 juni, 22u Belgische tijd
    expect(keuringGeldig('2026-03-01', new Date('2026-06-30T22:30:00Z'))).toBe(false) // 1 juli, 0u30 Belgische tijd
    expect(keuringGeldig('2026-12-01', nu)).toBe(false) // in de toekomst: tikfout
    expect(ontbreektVoorIndienen({ ...volledig, medischeKeuringOp: '2025-01-01' }, nu)).toEqual(['geldige keuringsdatum'])
  })

  it('een gewoon lid heeft geen keuring of attest nodig en speelt nooit', () => {
    const lid = { ...volledig, soortLid: 'lid', medischeKeuringOp: null, heeftAttest: false }
    expect(ontbreektVoorIndienen(lid, nu)).toEqual([])
    expect(isSpeelgerechtigd({ ...lid, vergunningsstatus: 'geldig', medischAttest: true })).toBe(false)
    expect(registratieIcoon(lid, nu).icoon).toBe('👤')
  })

  it('icoon volgt de status', () => {
    expect(registratieIcoon({ ...volledig, registratieStatus: 'ingediend' }, nu).icoon).toBe('⏳')
    expect(registratieIcoon({ ...volledig, registratieStatus: 'afgekeurd' }, nu).icoon).toBe('✗')
    expect(registratieIcoon({ ...volledig, vergunningsstatus: 'geldig', medischAttest: true }, nu).icoon).toBe('✅')
  })

  it('speelgerechtigd los van het doktersverbod om hoger te spelen', () => {
    expect(isSpeelgerechtigd({ vergunningsstatus: 'geldig', medischAttest: true })).toBe(true)
    expect(isSpeelgerechtigd({ vergunningsstatus: 'geldig', medischAttest: true, actief: false })).toBe(false)
    expect(isSpeelgerechtigd({ vergunningsstatus: 'aangevraagd', medischAttest: true })).toBe(false)
  })

  it('de club bewerkt niet terwijl de federatie beslist', () => {
    expect(clubMagBewerken('ingediend')).toBe(false)
    expect(clubMagBewerken('afgekeurd')).toBe(true)
    expect(clubMagBewerken(null)).toBe(true)
  })

  it('e-mailadres verplicht vanaf 13 jaar (instelbaar)', () => {
    const zonder = { ...volledig, email: '' }
    expect(ontbreektVoorIndienen(zonder, nu)).toEqual(['e-mailadres'])
    // 12 jaar: niet verplicht
    expect(ontbreektVoorIndienen({ ...zonder, birthDate: '2014-01-01' }, nu)).toEqual([])
    // grens op 16 gezet: een 14-jarige hoeft niet
    expect(ontbreektVoorIndienen({ ...zonder, birthDate: '2012-01-01' }, nu, 16)).toEqual([])
    expect(emailVerplicht('2013-10-20', 13, nu)).toBe(true)
    expect(emailVerplicht('2013-10-21', 13, nu)).toBe(false)
    expect(ontbreektVoorIndienen({ ...volledig, email: 'geen-adres' }, nu)).toEqual(['e-mailadres'])
  })

  it('volledige naam zonder dubbele spaties', () => {
    expect(volledigeNaam('  An ', ' De  Smet ')).toBe('An De Smet')
  })

  it('een gewoon lid kan niet opgesteld worden', () => {
    const s = playerSelectability(
      { vergunningsstatus: 'geldig', medischAttest: true, birthDate: '2000-01-01', soortLid: 'lid' },
      'senioren',
      2026,
    )
    expect(s.level).toBe('block')
    expect(s.reasons).toContain('Gewoon lid — geen speler.')
  })

  it('een lid dat speler wordt: eerst zijn gegevens, de keuring komt later', () => {
    const kind = { soortLid: 'lid', wordtSpeler: true, voornaam: 'Noor', achternaam: 'Peeters', birthDate: '2016-05-01' }
    expect(ontbreektVoorIndienen(kind, new Date('2026-09-01'))).toEqual(['geslacht', 'e-mailadres ouder', 'ploeg'])
    expect(ontbreektVoorIndienen({ ...kind, geslacht: 'v', ouderEmail: 'mama@x.be' }, new Date('2026-09-01'))).toEqual(['ploeg'])
    expect(registratieIcoon(kind)).toMatchObject({ label: 'Wordt speler', toon: 'todo' })
    expect(registratieIcoon({ ...kind, wordtSpeler: false }).toon).toBe('lid')
  })
})
