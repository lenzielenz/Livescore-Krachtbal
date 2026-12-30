import { describe, expect, it } from 'vitest'

import { ADRES, doorsturen, eigenAdressen } from '@/lib/merk'

const NIEUW = `https://${ADRES}`
const OUD = 'https://livescore.roodgries.be'

describe('doorsturen van het oude adres', () => {
  it('pagina’s gaan naar het nieuwe adres zodra dat ingesteld staat', () => {
    expect(doorsturen('livescore.roodgries.be', '/match/12', 'GET', NIEUW)).toBe(NIEUW)
    expect(doorsturen('LIVESCORE.roodgries.be:443', '/', 'HEAD', `${NIEUW}/`)).toBe(NIEUW)
    expect(doorsturen('www.krachtbal.live', '/', 'GET', NIEUW)).toBe(NIEUW)
  })
  it('zolang de site nog op het oude adres staat, gebeurt er niets', () => {
    expect(doorsturen('livescore.roodgries.be', '/', 'GET', OUD)).toBeNull()
    expect(doorsturen('livescore.roodgries.be', '/', 'GET', undefined)).toBeNull()
    expect(doorsturen('livescore.roodgries.be', '/', 'GET', 'https://livescore.up.railway.app')).toBeNull()
    expect(doorsturen('livescore.roodgries.be', '/', 'GET', 'geen adres')).toBeNull()
  })
  it('de API blijft op het oude adres antwoorden: apps, agenda’s en taken kennen dat nog', () => {
    expect(doorsturen('livescore.roodgries.be', '/api/agenda.ics', 'GET', NIEUW)).toBeNull()
    expect(doorsturen('livescore.roodgries.be', '/inloggen', 'POST', NIEUW)).toBeNull()
  })
  it('het nieuwe adres en andere omgevingen blijven waar ze zijn', () => {
    expect(doorsturen(ADRES, '/', 'GET', NIEUW)).toBeNull()
    expect(doorsturen('krachtbal-demo.up.railway.app', '/', 'GET', NIEUW)).toBeNull()
    expect(doorsturen(null, '/', 'GET', NIEUW)).toBeNull()
  })
})

describe('van welke adressen een ingelogde aanvraag mag komen', () => {
  it('live: oud én nieuw, zonder dubbels', () => {
    expect(eigenAdressen(OUD).sort()).toEqual([OUD, NIEUW, 'https://www.krachtbal.live'].sort())
    expect(eigenAdressen(NIEUW)).toHaveLength(3)
  })
  it('een test- of demo-omgeving vertrouwt enkel zichzelf', () => {
    expect(eigenAdressen('https://krachtbal-demo.up.railway.app')).toEqual(['https://krachtbal-demo.up.railway.app'])
    expect(eigenAdressen('http://localhost:3000')).toEqual(['http://localhost:3000'])
  })
})
