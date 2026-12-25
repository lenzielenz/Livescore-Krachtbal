import { describe, expect, it } from 'vitest'

import { bronSeizoenen, datumUitNaam, extVan, type Kijker, klopt, leesBron, magBeheren, magZien, NIEMAND, zichtKeuzes } from '@/lib/documenten'
import { leesLeden, organenLijst, STANDAARD_ORGANEN } from '@/lib/organen'
import { generateVerslagPdf } from '@/lib/submit/pdf-verslag'
import { heeftVerslag, leesAanwezig, leesPunten, schuif, volgende } from '@/lib/vergadering'

const kijker = (x: Partial<Kijker>): Kijker => ({ ...NIEMAND, ingelogd: true, ...x })

describe('wie ziet wat', () => {
  const fed = { club: null, orgaan: 'nsc' }
  const club = { club: 7, orgaan: null }
  it('een verslag van een comité', () => {
    const [f, lid, staf, buiten] = [kijker({ fed: true }), kijker({ organen: ['nsc'] }), kijker({ club: 7 }), NIEMAND]
    expect([f, lid, staf, buiten].map((k) => magZien(k, fed, 'intern'))).toEqual([true, true, false, false])
    expect([f, lid, staf, buiten].map((k) => magZien(k, fed, 'clubs'))).toEqual([true, true, true, false])
    expect([f, lid, staf, buiten].map((k) => magZien(k, fed, 'iedereen'))).toEqual([true, true, true, true])
    expect(magBeheren(kijker({ organen: ['weer'] }), fed)).toBe(false)
    // Een document van de federatie zelf (geen comité) is niet van elk comité.
    expect(magBeheren(lid, { club: null, orgaan: null })).toBe(false)
  })
  it('een verslag van een club blijft van de club: ook de federatie ziet het niet', () => {
    const [f, eigen, ander, speler] = [kijker({ fed: true }), kijker({ club: 7 }), kijker({ club: 8 }), kijker({ leden: [7] })]
    expect([f, eigen, ander, speler].map((k) => magZien(k, club, 'intern'))).toEqual([false, true, false, false])
    expect([f, eigen, ander, speler].map((k) => magZien(k, club, 'leden'))).toEqual([false, true, false, true])
  })
  it('de keuzes passen bij wie vergadert', () => {
    expect(zichtKeuzes(true).map(([z]) => z)).toEqual(['intern', 'leden', 'iedereen'])
    expect(zichtKeuzes(false).map(([z]) => z)).toEqual(['intern', 'clubs', 'iedereen'])
  })
})

describe('krachtbal.be lezen', () => {
  it('verslagen: datum uit de naam, geen dubbels, enkel van de eigen site', () => {
    const l = leesBron(
      `<!-- <a href="verslagen/oud_01012020.pdf">weg</a> -->
       <a href="verslagen/1_nsc/01_NSC_26092025.pdf">01_NSC_26092025.pdf</a>
       <a href="http://krachtbal.be/verslagen/1_nsc/01_NSC_26092025.pdf">nog eens</a>
       <a href="verslagen/5/01_verslag_Limburg_20260901.pdf">01_verslag_Limburg_20260901.pdf</a>
       <a href="verslagen/1_nsc/JAARVERSLAG%202025-2026.pdf">JAARVERSLAG 2025-2026.pdf</a>
       <a href="https://evil.be/verslag_26092025.pdf">x</a><a href="https://krachtbal.be.evil.be/a.pdf">x</a>`,
      'verslagen.php?seizoen=2025-2026&org=1',
      'verslag',
    )
    expect(l.map((d) => [d.titel, d.soort, d.datum])).toEqual([
      ['Verslag', 'verslag', '2025-09-26'],
      ['Verslag', 'verslag', '2026-09-01'],
      ['Jaarverslag 2025-2026', 'ander', null],
    ])
    expect(l[0]).toMatchObject({ orgaan: 'nsc', seizoen: '2025-2026', url: 'https://www.krachtbal.be/verslagen/1_nsc/01_NSC_26092025.pdf' })
  })
  it('formulieren krijgen de naam uit de kop erboven', () => {
    const l = leesBron('<h4>medisch attest(pdf)</h4><ul><li><a href="formulieren/formulier_15.pdf"><i></i></a></li><li><a href="formulieren/formulier_15.pdf;"><i></i></a></li></ul><h4>Onkosten (xlsx)</h4><a href="formulieren/f8.xlsx"></a>', 'formulieren.php', 'formulier')
    expect(l.map((d) => [d.titel, d.ext])).toEqual([['Medisch attest', 'pdf'], ['Onkosten', 'xlsx']])
  })
  it('datums, seizoenen en bestanden', () => {
    expect(['NSC_18112025', 'x_20260901', '31022026', 'zonder', '123456789'].map(datumUitNaam)).toEqual(['2025-11-18', '2026-09-01', null, null, null])
    expect(bronSeizoenen('2022-2023')).toEqual(['2022-2023', '2021-2022', '2020-2021'])
    expect(['A.PDF', 'b.jpeg', 'c.exe', 'pdf'].map(extVan)).toEqual(['pdf', 'jpg', null, null])
    expect(klopt('pdf', Buffer.from('%PDF-1.4'))).toBe(true)
    expect(klopt('pdf', Buffer.from('<html>'))).toBe(false)
  })
})

describe('vergadering', () => {
  it('leest enkel wat geldig is', () => {
    const [p] = leesPunten([{ t: ' Beker ', v: 'x', acties: [{ t: 'Bellen', wie: 'An', tegen: '2026-13-40' }, { t: ' ' }] }, { t: '' }, null])
    expect(p).toMatchObject({ t: 'Beker', b: '', acties: [{ t: 'Bellen', wie: 'An', u: null, tegen: null, klaar: false }] })
    expect(leesPunten('kapot')).toEqual([])
    expect(leesAanwezig([{ n: 'An', s: 'ja' }, { n: 'Bo', s: 'raar' }, {}])).toEqual([{ n: 'An', u: null, s: 'ja' }, { n: 'Bo', u: null, s: null }])
  })
  it('schuift en tikt rond', () => {
    const l = leesPunten([{ id: 'a', t: 'A' }, { id: 'b', t: 'B' }])
    expect(schuif(l, 'b', -1).map((p) => p.id)).toEqual(['b', 'a'])
    expect(schuif(l, 'a', -1)).toBe(l)
    expect([null, 'ja', 'verontschuldigd', 'nee'].map((s) => volgende(s as never))).toEqual(['ja', 'verontschuldigd', 'nee', null])
    expect(heeftVerslag(l)).toBe(false)
  })
  it('de PDF overleeft emoji, vreemde tekens en heel lange tekst', async () => {
    const b = await generateVerslagPdf({
      wie: 'Nationaal Sportcomité ✓',
      titel: 'Verslag',
      datum: '2026-12-01T19:00:00Z',
      plaats: 'Brugge → zaal 2',
      aanwezig: [{ n: 'Łukasz 🏐', u: null, s: 'ja' }],
      punten: leesPunten([{ t: 'Beker', v: `## Kop\n- **een**\n1. twee\n\n${'woord '.repeat(1500)}\nhttps://x.be/${'a'.repeat(300)}`, b: 'Ja ✓', acties: [{ t: 'Doen', wie: 'An', tegen: '2027-01-05' }] }]),
      klaar: false,
    })
    expect(Buffer.from(b).subarray(0, 5).toString()).toBe('%PDF-')
  })
})

describe('comités', () => {
  it('de vaste lijst, met de leden van de federatie erin', () => {
    const l = organenLijst([{ code: 'nsc', naam: 'NSC', leden: [{ n: 'An', f: 'Voorzitter', u: 3 }, { n: ' ' }] }, { code: 'jeugd', naam: 'Jeugdcommissie' }])
    expect(l).toHaveLength(STANDAARD_ORGANEN.length + 1)
    expect(l.find((o) => o.code === 'nsc')).toMatchObject({ leden: [{ n: 'An', f: 'Voorzitter', u: 3 }], eigen: false })
    expect(l.at(-1)).toMatchObject({ code: 'jeugd', kort: 'Jeugdcommissie', eigen: true })
    expect(leesLeden([{ n: 'x', u: -1 }, { n: 'y', u: '4' }])).toEqual([{ n: 'x', f: '', u: null }, { n: 'y', f: '', u: null }])
  })
})
