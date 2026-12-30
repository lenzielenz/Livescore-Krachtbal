import { describe, expect, it } from 'vitest'

import { beoordeelAttest, korteNaam, naamPast, naamUitBestand, opgegevenUit, voorstelUit } from '@/lib/attest'
import type { AttestLezing } from '@/lib/medische-kaart-lezen'

const lezing = (g: boolean | null, h: boolean | null, uitlijning: 'merken' | 'qr' = 'merken'): AttestLezing => ({
  uitlijning,
  vakjes: { geschikt: { aangekruist: g, inkt: 0 }, nietHoger: { aangekruist: h, inkt: 0 } },
})

describe('beoordeelAttest: enkel automatisch goedgekeurd als alles juist staat', () => {
  it('QR van het lid, vier hoeken, geschikt aangekruist, "mag niet hoger" duidelijk → goedgekeurd', () => {
    expect(beoordeelAttest({ lid: true, viaQr: true, lezing: lezing(true, false) }).status).toBe('goedgekeurd')
    expect(beoordeelAttest({ lid: true, viaQr: true, lezing: lezing(true, true) }).status).toBe('goedgekeurd')
  })
  it('al de rest gaat naar de federatie, met een reden', () => {
    const geval = [
      { lid: false, viaQr: false, lezing: lezing(true, false) }, // blanco
      { lid: true, viaQr: false, lezing: null }, // eigen formulier van de arts
      { lid: true, viaQr: true, lezing: lezing(true, false, 'qr') }, // hoeken niet in beeld
      { lid: true, viaQr: true, lezing: lezing(false, false) }, // niet geschikt
      { lid: true, viaQr: true, lezing: lezing(null, false) }, // onduidelijk
      { lid: true, viaQr: true, lezing: lezing(true, null) }, // "mag niet hoger" onduidelijk
    ]
    for (const g of geval) {
      const b = beoordeelAttest(g)
      expect(b.status, JSON.stringify(g)).toBe('nakijken')
      expect(b.reden).toBeTruthy()
    }
  })
  it('zonder stempel of handtekening: een mens kijkt na', () => {
    const met = (o: object) => beoordeelAttest({ lid: true, viaQr: true, lezing: { ...lezing(true, false), stempel: true, handtekening: true, ...o } })
    expect(met({}).status).toBe('goedgekeurd')
    expect(met({ stempel: false })).toMatchObject({ status: 'nakijken', reden: expect.stringContaining('stempel') })
    expect(met({ handtekening: false }).reden).toContain('handtekening')
  })
  it('een blanco attest: eerst naar de club als die gekend is, anders naar de federatie; met een lid nooit langs de club', () => {
    expect(beoordeelAttest({ lid: false, viaQr: false, lezing: lezing(true, false), bijClub: true })).toEqual({ status: 'club', reden: null })
    expect(beoordeelAttest({ lid: false, viaQr: false, lezing: lezing(true, false) }).status).toBe('nakijken')
    expect(beoordeelAttest({ lid: true, viaQr: true, lezing: lezing(null, false), bijClub: true }).status).toBe('nakijken')
  })
  it('de federatie zelf keurt meteen goed — maar een blanco attest heeft eerst een lid nodig', () => {
    expect(beoordeelAttest({ lid: true, viaQr: false, lezing: null, doorFederatie: true }).status).toBe('goedgekeurd')
    expect(beoordeelAttest({ lid: false, viaQr: false, lezing: null, doorFederatie: true }).status).toBe('nakijken')
  })
})

describe('wie zonder login oplaadt, ziet enkel "Kaat K."', () => {
  it('voornaam + eerste letter van de familienaam', () => {
    expect(korteNaam('Kaat', 'Kaat Van den Broeck')).toBe('Kaat V.')
    expect(korteNaam(null, 'Jan Peeters')).toBe('Jan P.')
    expect(korteNaam('Lien', 'Lien')).toBe('Lien')
    expect(korteNaam(null, null)).toBe('Het lid')
  })
})

describe('opgegevenUit (blanco attest)', () => {
  it('naam verplicht, de rest nagekeken', () => {
    expect(opgegevenUit({ naam: 'x' })).toBeNull()
    expect(opgegevenUit({ naam: ' Kaat Kaart ', geboortedatum: '2011-03-12', club: 'KBC', email: 'Ouder@Voorbeeld.be' })).toEqual({
      naam: 'Kaat Kaart',
      geboortedatum: '2011-03-12',
      club: 'KBC',
      email: 'ouder@voorbeeld.be',
    })
    expect(opgegevenUit({ naam: 'Kaat Kaart', geboortedatum: '12/03/2011', email: 'geen-mail' })).toMatchObject({ geboortedatum: null, email: null, club: null })
  })
})

describe('van wie is dit blanco attest?', () => {
  const leden = [
    { id: 1, naam: 'Kaat Kaart', geboren: '2011-03-12' },
    { id: 2, naam: 'Élise De Cock', geboren: '2012-05-01' },
    { id: 3, naam: 'Jan Peeters', geboren: '2010-01-01' },
    { id: 4, naam: 'Jan Peeters', geboren: '2014-09-09' },
    { id: 5, naam: 'Tom Oud', geboren: '' },
  ]
  const v = (naam: string, geboortedatum: string | null = null) => voorstelUit({ naam, geboortedatum }, leden)
  it('enkel een voorstel als het er precies één kan zijn', () => {
    expect(v('kaart kaat')).toBe(1)
    expect(v('Elise de Cock', '2012-05-01')).toBe(2)
    expect(v('Kaat Kaart', '2009-01-01')).toBeNull() // andere geboortedatum: niet dezelfde
    expect(v('Jan Peeters')).toBeNull() // twee keer
    expect(v('Jan Peeters', '2014-09-09')).toBe(4)
    expect(v('Tom Oud', '2001-01-01')).toBe(5) // het dossier heeft geen datum
    expect(v('Jan')).toBeNull()
    expect(voorstelUit(null, leden)).toBeNull()
  })
  it('zoeken: het begin van elk woord volstaat, zonder accenten', () => {
    expect(naamPast('eli co', 'Élise De Cock')).toBe(true)
    expect(naamPast('ock', 'Élise De Cock')).toBe(false)
    expect(naamPast('', 'Élise De Cock')).toBe(false)
  })
  it('een bestandsnaam die een naam is, helpt; die van een gsm niet', () => {
    expect(naamUitBestand('Kaat Kaart.jpg')).toBe('Kaat Kaart')
    expect(naamUitBestand('jan_peeters.pdf')).toBe('jan peeters')
    for (const n of ['IMG_2034.jpg', 'scan.pdf', 'WhatsApp Image 2026-12-30.jpeg', 'stapel (blad 3).pdf', 'a-foto.jpg']) expect(naamUitBestand(n), n).toBeNull()
  })
})
