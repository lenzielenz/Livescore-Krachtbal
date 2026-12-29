import { describe, expect, it } from 'vitest'

import { herkenKolommen, indexeer, leesDatum, leesGeslacht, leesRijen, leesSoort, netteNaam, persoonSleutel, splitsNaam, zoekBestaand } from '@/lib/ledenbestand'
import { bestandLezen, kiesPloeg, vindClub } from '@/lib/ledenbestand-server'

describe('kolommen herkennen', () => {
  it('leest de titels, ook met een voorblad erboven', () => {
    const { titelrij, kolommen } = herkenKolommen([
      ['Ledenlijst KVKBF 2026-2027'],
      ['Lidnr.', 'Naam', 'Voornaam', 'Geboortedatum', 'M/V', 'Vereniging', 'E-mailadres', 'E-mail ouder', 'GSM', 'Adres', 'Nr', 'Postcode', 'Gemeente'],
      ['1', 'Peeters', 'An', '01/02/2010', 'V', 'KBC X', 'a@b.be', 'o@b.be', '0470', 'Straat', '1', '8000', 'Brugge'],
    ])
    expect(titelrij).toBe(1)
    expect(kolommen).toEqual({ nummer: 0, achternaam: 1, voornaam: 2, geboortedatum: 3, geslacht: 4, club: 5, email: 6, ouderEmail: 7, telefoon: 8, straat: 9, huisnummer: 10, postcode: 11, gemeente: 12 })
  })

  it('kijkt naar de inhoud als er geen titels zijn', () => {
    const { titelrij, kolommen } = herkenKolommen(
      [
        ['Jan Peeters', '03/04/2008', 'm', 'KBC Baasrode', 'jan@test.be'],
        ['An Smet', '2010-12-31', 'v', 'KBC Baasrode', 'an@test.be'],
      ],
      ['KBC Baasrode'],
    )
    expect(titelrij).toBe(-1)
    expect(kolommen).toEqual({ geboortedatum: 1, geslacht: 2, club: 3, email: 4 })
  })
})

describe('cellen lezen', () => {
  it('datums in alle vormen, en geen onbestaande', () => {
    expect(['3/4/2008', '03-04-08', '2008-04-03', '2008-04-03 10:00', '3.4.2008'].map(leesDatum)).toEqual(Array(5).fill('2008-04-03'))
    expect(leesDatum('12/5/62')).toBe('1962-05-12')
    expect(['31/2/2010', '2010', 'x', ''].map(leesDatum)).toEqual([null, null, null, null])
  })
  it('geslacht en soort lid', () => {
    expect(['M', 'Jongen', 'vrouwelijk', 'F', '?'].map(leesGeslacht)).toEqual(['m', 'm', 'v', 'v', null])
    expect(['Speler', 'Heren', '', 'Spelend lid', 'Speler + bestuur'].map(leesSoort)).toEqual(Array(5).fill('speler'))
    expect(['Niet-spelend lid', 'Bestuurslid', 'Trainer', 'Scheidsrechter', 'Gewoon lid', 'Lid'].map(leesSoort)).toEqual(Array(6).fill('lid'))
  })
  it('namen splitsen en netjes schrijven', () => {
    expect(splitsNaam('DE SMET Jan')).toEqual({ voornaam: 'Jan', achternaam: 'DE SMET' })
    expect(splitsNaam('Jan De Smet')).toEqual({ voornaam: 'Jan', achternaam: 'De Smet' })
    expect(splitsNaam('De Smet, Jan')).toEqual({ voornaam: 'Jan', achternaam: 'De Smet' })
    expect(netteNaam('VAN DEN BERGH')).toBe('Van den Bergh')
    expect(netteNaam("D'HAENE-MAES")).toBe("D'Haene-Maes")
    expect(netteNaam('De Smet')).toBe('De Smet')
  })
  it('zegt waarom een rij niet kan', () => {
    const k = { voornaam: 0, achternaam: 1, geboortedatum: 2, club: 3 }
    const r = leesRijen([['Jan', 'Smet', '1/1/2010', 'X'], ['Jan', '', '', 'X'], ['Jan', 'Smet', '40/1/2010', 'X'], ['', '', '', ''], ['Jan', 'Smet', '', '']], -1, k)
    expect(r.map((x) => [x.nr, x.fout])).toEqual([[1, null], [2, 'Naam onvolledig'], [3, 'Geboortedatum "40/1/2010" klopt niet'], [5, 'Geen club']])
  })
})

describe('bestaande leden', () => {
  const ix = indexeer([
    { id: 1, naam: 'Jan De Smet', geboortedatum: '2010-01-01', nummer: 'K-100', clubId: 1 },
    { id: 2, naam: 'Jan De Smet', geboortedatum: '1980-01-01', nummer: '', clubId: 2 },
    { id: 3, naam: 'An Maes', geboortedatum: null, nummer: '', clubId: 1 },
  ])
  const rij = (o: Record<string, unknown>) => ({ ...leesRijen([['', '']], -1, {})[0], nr: 1, voornaam: 'Jan', achternaam: 'De Smet', geboortedatum: null, nummer: '', ...o }) as never
  it('op nummer, of op naam met dezelfde geboortedatum; een naamgenoot is iemand anders', () => {
    expect(zoekBestaand(rij({ nummer: 'k100' }), 9, ix)?.id).toBe(1)
    expect(zoekBestaand(rij({ nummer: 'k100', voornaam: 'Piet', achternaam: 'Claes' }), 9, ix)).toBeNull()
    expect(zoekBestaand(rij({ geboortedatum: '1980-01-01' }), 1, ix)?.id).toBe(2)
    expect(zoekBestaand(rij({ geboortedatum: '1999-01-01' }), 1, ix)).toBeNull()
    expect(zoekBestaand(rij({ voornaam: 'An', achternaam: 'Maes', geboortedatum: '2001-01-01' }), 1, ix)?.id).toBe(3)
    expect(zoekBestaand(rij({ voornaam: 'An', achternaam: 'Maes', geboortedatum: '2001-01-01' }), 2, ix)).toBeNull()
    expect(persoonSleutel('Élodie van der Meer')).toBe(persoonSleutel('VAN DER MEER elodie'))
  })
})

describe('club en ploeg', () => {
  it('vindt de club ondanks een andere schrijfwijze', () => {
    const clubs = [{ id: 1, naam: 'KBC Sint-Michiels' }, { id: 2, naam: 'Krachtbal Torhout' }, { id: 3, naam: 'Houtland Torhout' }]
    expect([vindClub('KBC St. Michiels', clubs), vindClub('KB Torhout', clubs), vindClub('Torhout', clubs), vindClub('Brugge', clubs), vindClub('Sint Michiels KBC', clubs)]).toEqual([1, 2, 2, null, 1])
  })
  it('kiest de ploeg uit het bestand, anders die van de leeftijd, en gokt niet', () => {
    const p = (id: number, reeks: string, cat: string, voor: 'm' | 'v' | null) => ({ id, naam: `X ${reeks}`, reeks, cat, voor }) as never
    const ploegen = [p(1, 'U14J', 'U14', 'm'), p(2, 'U14M', 'U14', 'v'), p(3, 'LH', 'senioren', 'm'), p(4, 'RHA', 'senioren', 'm')]
    const r = (o: object) => ({ ploeg: '', soort: 'speler', geslacht: 'm', ...o }) as never
    expect(kiesPloeg(r({}), 'U14', ploegen)?.id).toBe(1)
    expect(kiesPloeg(r({ geslacht: 'v' }), 'U14', ploegen)?.id).toBe(2)
    expect(kiesPloeg(r({ geslacht: 'v' }), 'U12', ploegen)?.id).toBe(2)
    expect(kiesPloeg(r({}), 'senioren', ploegen)).toBeNull()
    expect(kiesPloeg(r({ ploeg: 'RHA' }), 'senioren', ploegen)?.id).toBe(4)
    expect(kiesPloeg(r({ soort: 'lid' }), 'senioren', ploegen)).toBeNull()
  })
  it('leest een oude Windows-csv met accenten', () => {
    const r = bestandLezen(Buffer.from('Naam;Voornaam\nMaes;Ren\xe9', 'latin1'), 'leden.csv')
    expect(r.ok && r.rijen[1]).toEqual(['Maes', 'René'])
    expect(bestandLezen(Buffer.from('x'), 'a.xls').ok).toBe(false)
  })
})
