import { describe, expect, it } from 'vitest'

import { ogmCijfers } from '@/lib/facturatie'
import { geldigIban, leesTarieven, lidgeldBeeld, lidgeldIdUitOgm, lidgeldOgm, maakSchijven, plusMaanden, soortVoor, leesToeslagen } from '@/lib/lidgeld'
import { leesAanvraag } from '@/lib/lid-aanvraag'

describe('lidgeld', () => {
  it('schijven tellen altijd op tot het bedrag, één per maand', () => {
    const s = maakSchijven(100, 3, 14, '2026-12-24')
    expect(s).toEqual([
      { bedrag: 33.34, vervaldag: '2027-01-07' },
      { bedrag: 33.33, vervaldag: '2027-02-07' },
      { bedrag: 33.33, vervaldag: '2027-03-07' },
    ])
    expect(plusMaanden('2027-01-31', 1)).toBe('2027-02-28')
    expect(plusMaanden('2027-01-31', 2)).toBe('2027-03-31')
    expect(maakSchijven(90, 99, 1, '2026-12-24')).toHaveLength(6)
  })

  it('de stand volgt uit de betalingen', () => {
    const s = maakSchijven(90, 3, 14, '2026-12-24')
    const b = (bedrag: number, datum = '2026-12-26') => ({ bedrag, datum })
    expect(lidgeldBeeld(s, [], false, '2026-12-25')).toMatchObject({ stand: 'open', open: 90, volgende: { nr: 1, open: 30 } })
    expect(lidgeldBeeld(s, [], false, '2027-01-07').stand).toBe('open')
    expect(lidgeldBeeld(s, [], false, '2027-01-08').stand).toBe('laat')
    expect(lidgeldBeeld(s, [b(40)], false, '2027-01-08')).toMatchObject({ stand: 'deels', open: 50, volgende: { nr: 2, open: 20 } })
    expect(lidgeldBeeld(s, [b(40), b(60)], false, '2028-01-08')).toMatchObject({ stand: 'betaald', open: 0, volgende: null })
    expect(lidgeldBeeld(s, [], true, '2028-01-08')).toMatchObject({ stand: 'kwijt', open: 0 })
  })

  it('de mededeling is geldig en leidt terug naar het lidgeld, nooit naar een factuur', () => {
    for (const id of [1, 42, 987654321]) {
      expect(ogmCijfers(lidgeldOgm(id))).not.toBeNull()
      expect(lidgeldIdUitOgm(lidgeldOgm(id))).toBe(id)
    }
    expect(lidgeldIdUitOgm('+++202/6000/00797+++')).toBeNull()
  })

  it('iban en tarieven', () => {
    expect(geldigIban('BE68 5390 0754 7034')).toBe('BE68539007547034')
    expect(geldigIban('BE68 5390 0754 7035')).toBeNull()
    expect(geldigIban('')).toBeNull()
    expect(leesTarieven({ U12: 120, U14: '150', U16: -5, hacker: 3, lid: 0 })).toEqual({ U12: 120, U14: 150 })
    expect(soortVoor('2016-05-01', 'speler', 2026)).toBe('U12')
    expect(soortVoor('2016-05-01', 'lid', 2026)).toBe('lid')
  })
})

describe('online lid worden', () => {
  const nu = new Date('2026-12-24T12:00:00Z')
  const goed = { voornaam: ' Noor ', achternaam: 'Maes', birthDate: '2016-05-01', geslacht: 'v', ouderNaam: 'Mia Maes', ouderTelefoon: '0470 12 34 56', ouderEmail: 'Ouder@Test.be', telefoon: '', straat: 'Dorp 1', postcode: '8490', gemeente: 'Jabbeke', akkoord: true }
  it('een kind heeft een ouder nodig, een volwassene een eigen adres', () => {
    expect(leesAanvraag(goed, nu)).toMatchObject({ ok: true, data: { voornaam: 'Noor', ouderEmail: 'ouder@test.be', soortLid: 'speler', toestemmingFoto: false } })
    expect(leesAanvraag({ ...goed, ouderEmail: '' }, nu)).toMatchObject({ ok: false })
    expect(leesAanvraag({ ...goed, ouderTelefoon: '' }, nu)).toMatchObject({ ok: false })
    // Zonder eigen nummer geldt dat van de ouder; onbekende hulp valt weg.
    expect(leesAanvraag({ ...goed, helpt: ['bar', 'x'], opmerking: ' enkel  zondag ' }, nu)).toMatchObject({ ok: true, data: { telefoon: '0470 12 34 56', helpt: ['bar'], opmerking: 'enkel zondag' } })
    expect(leesAanvraag({ ...goed, birthDate: '1990-01-01', ouderEmail: '' }, nu)).toMatchObject({ ok: false })
    expect(leesAanvraag({ ...goed, birthDate: '1990-01-01', ouderEmail: '', email: 'n@test.be', telefoon: '0470 12 34 56' }, nu)).toMatchObject({ ok: true })
  })
  it('weigert onzin', () => {
    for (const x of [{ akkoord: 'ja' }, { birthDate: '2030-01-01' }, { birthDate: 'x' }, { birthDate: '2016-02-31' }, { birthDate: '2016-13-01' }, { postcode: '99' }, { telefoon: '1' }, { geslacht: 'x' }, { voornaam: '' }]) expect(leesAanvraag({ ...goed, ...x }, nu).ok).toBe(false)
  })

  it('toeslag: enkel wie op die dag te laat was, en nooit dubbel', () => {
    const s = [{ bedrag: 50, vervaldag: '2027-07-20' }]
    const t = [{ na: '2027-08-02', bedrag: 10 }, { na: '2027-09-02', bedrag: 20 }]
    const beeld = (dag: string, ...betaald: [number, string][]) => lidgeldBeeld(s, betaald.map(([bedrag, datum]) => ({ bedrag, datum })), false, dag, t)
    expect(beeld('2027-08-02')).toMatchObject({ open: 50, toeslag: 0 })
    expect(beeld('2027-08-03')).toMatchObject({ open: 60, toeslag: 10, stand: 'laat' })
    expect(beeld('2027-09-03')).toMatchObject({ open: 80, toeslag: 30 })
    // Op tijd betaald: later komt er niets meer bij.
    expect(beeld('2027-12-01', [50, '2027-08-02'])).toMatchObject({ stand: 'betaald', toeslag: 0 })
    // Na de eerste datum betaald mét toeslag: de tweede geldt niet.
    expect(beeld('2027-12-01', [60, '2027-08-20'])).toMatchObject({ stand: 'betaald', toeslag: 10 })
    // Later lid geworden, dus nog niet vervallen op die dag: geen toeslag.
    expect(lidgeldBeeld([{ bedrag: 50, vervaldag: '2027-10-01' }], [], false, '2027-09-20', t)).toMatchObject({ stand: 'open', toeslag: 0 })
    // In schijven en op schema: geen toeslag.
    expect(lidgeldBeeld([{ bedrag: 25, vervaldag: '2027-07-20' }, { bedrag: 25, vervaldag: '2027-10-20' }], [{ bedrag: 25, datum: '2027-07-19' }], false, '2027-09-20', t)).toMatchObject({ open: 25, toeslag: 0 })
    expect(leesToeslagen([{ na: 'x', bedrag: 1 }, { na: '2027-09-02', bedrag: 20 }, { na: '2027-08-02', bedrag: 10 }, { na: '2027-08-03', bedrag: -1 }])).toEqual(t)
  })
})
