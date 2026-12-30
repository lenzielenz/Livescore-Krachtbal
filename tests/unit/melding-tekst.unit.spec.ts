import { describe, expect, it } from 'vitest'

import { leesMelding, wedstrijdRegels } from '@/lib/melding-tekst'

describe('wedstrijden in een melding', () => {
  it('per dag, het uur vooraan, in de volgorde van de klok', () => {
    const t = wedstrijdRegels([
      { wat: 'HO Beitem – KBK Ichtegem', datum: '2027-01-10T09:00:00Z' },
      { wat: 'KBC Male – D&W Koekelare', datum: '2027-01-09T16:00:00Z' },
      { wat: 'KBC Male – KRB Jabbeke', datum: '2027-01-09T14:30:00Z' },
    ])
    expect(t).toBe('zaterdag 9 januari\n15:30 KBC Male – KRB Jabbeke\n17:00 KBC Male – D&W Koekelare\nzondag 10 januari\n10:00 HO Beitem – KBK Ichtegem')
    expect(leesMelding(t).map((r) => r.soort)).toEqual(['dag', 'wedstrijd', 'wedstrijd', 'dag', 'wedstrijd'])
    expect(leesMelding(t)[1]).toEqual({ soort: 'wedstrijd', uur: '15:30', tekst: 'KBC Male – KRB Jabbeke' })
  })
  it('kapt een heel lange lijst af', () => {
    const t = wedstrijdRegels(Array.from({ length: 13 }, (_, i) => ({ wat: `A – B${i}`, datum: new Date(Date.UTC(2027, 0, 9, 8, i)) })))
    expect(t.split('\n').at(-1)).toBe('en nog 3')
  })
})

describe('een melding lezen', () => {
  it('zet ook de oude, lopende zinnen op een rij', () => {
    expect(leesMelding('KBC Male – D&W Koekelare, 9 januari 2027 om 17:00\nKBC Male – KRB Jabbeke, 9 januari 2027 om 18:30\nBevestig even.')).toEqual([
      { soort: 'dag', tekst: 'zaterdag 9 januari' },
      { soort: 'wedstrijd', uur: '17:00', tekst: 'KBC Male – D&W Koekelare' },
      { soort: 'wedstrijd', uur: '18:30', tekst: 'KBC Male – KRB Jabbeke' },
      { soort: 'zin', tekst: 'Bevestig even.' },
    ])
    expect(leesMelding('Male – Beitem, 9 januari 2027 om 17:00. Zoek iemand anders.').at(-1)).toEqual({ soort: 'zin', tekst: 'Zoek iemand anders.' })
  })
  it('laat al de rest zoals het is', () => {
    expect(leesMelding('Naar 9 januari 2027 om 17:00. Akkoord?')).toEqual([{ soort: 'zin', tekst: 'Naar 9 januari 2027 om 17:00. Akkoord?' }])
    expect(leesMelding('12:30 telt niet zonder dag')).toEqual([{ soort: 'zin', tekst: '12:30 telt niet zonder dag' }])
    expect(leesMelding(null)).toEqual([])
  })
})
