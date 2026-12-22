import { describe, it, expect } from 'vitest'

import { bekerLabel, bekerRondeUitTekst, isBekerMatch, regelReeks } from '@/lib/beker'
import { parseBekerHtml, splitsPloeg } from '@/lib/beker-import'
import { zoekBekerPloeg, zoekPloegVoorBeker } from '@/lib/beker-toepassen'
import { dedupeKey } from '@/lib/dedupe'
import { isAdultReeks, reeksHalfDurationSeconds } from '@/lib/reeksen'

// Eén kaartje zoals krachtbal.be/bekercompetitie.php het toont (opbouw overgenomen van de pagina).
const kaartje = (label: string, datum: string, uur: string, thuis: string, score: string, uit: string, scheids = 'Nog Niet Toegewezen') => `
  <div class="kb-natdatagrid"><div class="kb-griditem">
    <ul class="kb-nhadateholder"><li><span>${label}</span></li><li><span>${datum}</span></li><li><span>${uur}</span></li></ul>
    <ul class="kb-natlogoarea">
      <li><figure><a href="#"><img src="x.gif" alt=""></a></figure><span>${thuis}</span></li>
      <li><span> ${score} </span></li>
      <li><figure><a href="#"><img src="y.gif" alt=""></a></figure><span>${uit}</span></li>
    </ul>
    <div class="kb-locationarea"><i class="icon-location2"></i><span><a href="#">Pannenstraat 218, 8301 Heist</a></span></div>
    <div class="kb-locationarea"><span align="right"><img src="https://www.krachtbal.be/images/scheids.png"> ${scheids}</span></div>
  </div></div>`

describe('parseBekerHtml', () => {
  const html = `<html><body>
    ${kaartje('BHH 1/16e Finale', '19/12/2026', '20:00', 'KBC Heist (2NH)', '-', 't Klaverken Buggenhout (1NH)', 'Deleu Lars')}
    ${kaartje('BHH 1/16e Finale', '19/12/2026', '17:30', 'KBC St. Michiels (2NH)', '30 - 0', 'KBK Temse (2NH)')}
    ${kaartje('BU14M 1/4 Finale', '1/05/2027', '9:00', 'D&amp;W Koekelare', '-', 'KBK Ichtegem')}
    ${kaartje('XYZ 1/8e Finale', '1/05/2027', '9:00', 'A', '-', 'B')}
  </body></html>`
  const rijen = parseBekerHtml(html)

  it('leest beker, ronde, datum, uur, ploegen en reekscode', () => {
    expect(rijen).toHaveLength(3)
    expect(rijen[0]).toMatchObject({
      bekerCode: 'BHH',
      ronde: '1/16',
      datum: '2026-12-19',
      uur: '20:00',
      thuis: 'KBC Heist',
      thuisCode: '2NH',
      uit: 't Klaverken Buggenhout',
      uitCode: '1NH',
      score: null,
      terrein: 'Pannenstraat 218, 8301 Heist',
      scheidsrechter: 'Deleu Lars',
    })
  })

  it('neemt een ingevulde uitslag (forfait) mee en laat "nog niet toegewezen" weg', () => {
    expect(rijen[1].score).toEqual({ thuis: 30, uit: 0 })
    expect(rijen[1].scheidsrechter).toBeNull()
  })

  it('jeugd: geen reekscode, entiteiten gedecodeerd, uur aangevuld', () => {
    expect(rijen[2]).toMatchObject({ bekerCode: 'BU14M', ronde: '1/4', datum: '2027-05-01', uur: '09:00', thuis: 'D&W Koekelare', thuisCode: null })
  })
})

describe('beker-helpers', () => {
  it('ronde uit tekst', () => {
    expect(bekerRondeUitTekst('1/16e Finale')).toBe('1/16')
    expect(bekerRondeUitTekst('1/2 finale')).toBe('1/2')
    expect(bekerRondeUitTekst('Finale')).toBe('finale')
  })

  it('splitst ploeg en reekscode', () => {
    expect(splitsPloeg('t Botterken Baasrode A (1NH)')).toEqual({ naam: 't Botterken Baasrode A', code: '1NH' })
    expect(splitsPloeg('Krachtbal Torhout')).toEqual({ naam: 'Krachtbal Torhout', code: null })
  })

  it('label en herkenning', () => {
    const m = { reeks: 'beker', bekerCode: 'BHH', bekerRonde: '1/16' }
    expect(isBekerMatch(m)).toBe(true)
    expect(bekerLabel(m)).toBe('Beker Hoger Heren · 1/16e finale')
    expect(isBekerMatch({ reeks: 'LH' })).toBe(false)
  })

  it('spelregels en safeguarding volgen de leeftijdsgroep van de beker', () => {
    const u12 = { reeks: 'beker', bekerCode: 'BU12' }
    expect(regelReeks(u12)).toBe('U12')
    expect(isAdultReeks(regelReeks(u12))).toBe(false)
    expect(reeksHalfDurationSeconds(regelReeks(u12))).toBe(20 * 60)
    expect(isAdultReeks(regelReeks({ reeks: 'beker', bekerCode: 'BLD' }))).toBe(true)
    expect(regelReeks({ reeks: 'LH' })).toBe('LH')
  })
})

describe('zoekBekerPloeg', () => {
  const ploegen = [
    { id: 1, naam: 'KBC Heist', reeks: '2NAH' },
    { id: 2, naam: 'KBC Heist', reeks: 'U12' },
    { id: 3, naam: 't Botterken Baasrode', reeks: '1NAH' },
    { id: 4, naam: 'Krachtbal Torhout', reeks: 'U14JA' },
    { id: 5, naam: 'Krachtbal Torhout', reeks: 'U14JB' },
    { id: 6, naam: 'Krachtbal Torhout A', reeks: 'RHA' },
  ]
  const perNaam = new Map<string, { id: number; reeks: string; naam: string }[]>()
  for (const p of ploegen) perNaam.set(dedupeKey(p.naam), [...(perNaam.get(dedupeKey(p.naam)) ?? []), { id: p.id, reeks: p.reeks, naam: p.naam }])

  it('kiest de ploeg in de juiste reeks', () => {
    expect(zoekBekerPloeg(perNaam, 'KBC Heist', ['2NAH'])).toBe(1)
    expect(zoekBekerPloeg(perNaam, 'KBC Heist', ['U12', 'U12A', 'U12B'])).toBe(2)
  })
  it('"Baasrode A" in 1NH = onze "Baasrode" als die eenduidig is', () => {
    expect(zoekBekerPloeg(perNaam, 't Botterken Baasrode A', ['1NAH'])).toBe(3)
  })
  it('jeugd: "Torhout B" = de ploeg in de B-reeks', () => {
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Torhout B', ['U14J', 'U14JA', 'U14JB'])).toBe(5)
  })
  it('exacte naam gaat voor', () => {
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Torhout A', ['RHA', 'RHB', 'RHC'])).toBe(6)
  })
  it('onbekend = null, geen gok', () => {
    expect(zoekBekerPloeg(perNaam, 'HO Grote Brogel', ['LH', 'RHA'])).toBeNull()
  })
})

describe('zoekBekerPloeg — A/B in de jeugd', () => {
  it('"Torhout B" valt nooit terug op de enige Torhout als die in de A-reeks speelt', () => {
    const perNaam = new Map([[dedupeKey('Krachtbal Torhout'), [{ id: 9, reeks: 'U14JA', naam: 'Krachtbal Torhout' }]]])
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Torhout B', ['U14J', 'U14JA', 'U14JB'])).toBeNull()
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Torhout A', ['U14J', 'U14JA', 'U14JB'])).toBe(9)
  })
})

describe('zoekBekerPloeg — de reekscode beslist', () => {
  const ploegen = [
    { id: 800, naam: 'KBC St. Michiels A', reeks: '2NAH' },
    { id: 802, naam: 'KBC St. Michiels B', reeks: '2NAH' },
    { id: 862, naam: 'KBC St. Michiels A', reeks: '2NAHB' },
    { id: 325, naam: 'KBC St. Michiels', reeks: '1NAH' },
    { id: 755, naam: 'Krachtbal Torhout', reeks: 'RHA' },
    { id: 756, naam: 'Krachtbal Torhout', reeks: 'RHB' },
    { id: 745, naam: 'KBK Ichtegem A', reeks: 'U12A' },
    { id: 747, naam: 'KBK Ichtegem B', reeks: 'U12A' },
    { id: 742, naam: 'KBK Ichtegem', reeks: 'U12B' },
    { id: 900, naam: 'KB Wingene', reeks: 'RHC' },
  ]
  const perNaam = new Map<string, { id: number; reeks: string; naam: string }[]>()
  for (const p of ploegen) perNaam.set(dedupeKey(p.naam), [...(perNaam.get(dedupeKey(p.naam)) ?? []), { id: p.id, reeks: p.reeks, naam: p.naam }])

  it('"KBC Sint-Michiels (2NH)" = de 2NH-ploeg van de club, ook als die bij ons A heet', () => {
    expect(zoekBekerPloeg(perNaam, 'KBC Sint-Michiels', ['2NAH'])).toBe(800)
    expect(zoekBekerPloeg(perNaam, 'KBC St. Michiels', ['1NAH'])).toBe(325)
  })
  it('regionaal: de letter kiest de poule', () => {
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Torhout A', ['RHA', 'RHB', 'RHC'])).toBe(755)
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Torhout B', ['RHA', 'RHB', 'RHC'])).toBe(756)
  })
  it('exact dezelfde naam wint, ook in de andere jeugdpoule', () => {
    expect(zoekBekerPloeg(perNaam, 'KBK Ichtegem B', ['U12', 'U12A', 'U12B'])).toBe(747)
  })
  it('clubafkorting mag ontbreken of anders zijn', () => {
    expect(zoekBekerPloeg(perNaam, 'Krachtbal Wingene', ['RHA', 'RHB', 'RHC'])).toBe(900)
  })
})

describe('zoekPloegVoorBeker — bekerploegen', () => {
  it('vindt een ploeg die de import als bekerploeg aanmaakte, maar enkel in haar categorie', () => {
    const perNaam = new Map([[dedupeKey('HO Grote Brogel'), [{ id: 50, reeks: 'beker:senioren', naam: 'HO Grote Brogel' }]], [dedupeKey('KBK Temse'), [{ id: 51, reeks: 'beker:U18', naam: 'KBK Temse' }]]])
    expect(zoekPloegVoorBeker(perNaam, 'HO Grote Brogel', 'RRL', 'BLH')).toBe(50)
    expect(zoekPloegVoorBeker(perNaam, 'KBK Temse', null, 'BU18J')).toBe(51)
    expect(zoekPloegVoorBeker(perNaam, 'KBK Temse', '2NH', 'BHH')).toBeNull()
  })
})
