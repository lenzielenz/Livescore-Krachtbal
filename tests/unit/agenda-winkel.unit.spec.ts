import { describe, expect, it } from 'vitest'

import { type Aantallen, icsVan, isOpen, leesAantallen, leesInstap, sluitDag, verdeel } from '@/lib/agenda'
import { maakLijnen, metPrijzen, statusNaam, totaalVan } from '@/lib/winkel'

describe('agenda', () => {
  const a = { soort: 'instap' as const, dag: '2027-01-30', sluit: null, inschrijven: 'ploegen' as const, afgelast: false }
  it('een instaptornooi sluit een week vooraf, de rest de dag ervoor', () => {
    expect(sluitDag(a)).toBe('2027-01-23')
    expect(sluitDag({ ...a, soort: 'opleiding' })).toBe('2027-01-29')
    expect(sluitDag({ ...a, sluit: '2027-01-10' })).toBe('2027-01-10')
    expect(['2027-01-23', '2027-01-24'].map((d) => isOpen(a, d))).toEqual([true, false])
    expect(isOpen({ ...a, afgelast: true }, '2027-01-01')).toBe(false)
    expect(isOpen({ ...a, inschrijven: 'nee' }, '2027-01-01')).toBe(false)
  })

  it('wie erbij is volgt de volgorde; een grote groep houdt een kleinere niet tegen', () => {
    const i = (id: number, personen: number) => ({ id, personen, aantallen: {} as Aantallen })
    const v = verdeel([i(1, 4), i(2, 5), i(3, 2)], 'personen', 6)
    expect([v.ja.map((x) => x.id), v.wacht.map((x) => x.id), v.bezet]).toEqual([[1, 3], [2], 6])
    expect(verdeel([i(1, 40)], 'personen', null).wacht).toEqual([])
    const p = (id: number, aantallen: Aantallen) => ({ id, personen: 1, aantallen })
    expect(verdeel([p(1, { U8: 2, U12: 1 }), p(2, { U10: 1 })], 'ploegen', 3).wacht.map((x) => x.id)).toEqual([2])
  })

  it('aantallen uit een aanvraag', () => {
    expect(leesAantallen({ U8: '2', U10: -1, U12: 99, U14: 3 })).toEqual({ U8: 2, U12: 20 })
    expect(leesAantallen(null)).toEqual({})
  })

  it('leest de instaptornooien van krachtbal.be', () => {
    const l = leesInstap(`<h2>Instaptornooien U8-U10-U12</h2>
      <!-- <h4>Oud - 01/01/2020</h4> -->
      <h4>Koekelare - 26/09/2026</h4><ul><a href="Instap_26092026.pdf"></a><a href="Instap_26092026.pdf"></a></ul>
      <h4>Sint-Kruis - 5/12/2026</h4><ul><a href="https://evil.be/x.pdf"></a></ul>
      <h4>Fout - 31/02/2027</h4>`)
    expect(l).toEqual([
      { plaats: 'Koekelare', dag: '2026-09-26', link: 'https://www.krachtbal.be/Instap_26092026.pdf', bron: 'instap:2026-09-26:koekelare' },
      { plaats: 'Sint-Kruis', dag: '2026-12-05', link: null, bron: 'instap:2026-12-05:sint-kruis' },
    ])
  })

  it('een agendabestand met Belgische tijd en zonder rare tekens', () => {
    const b = { id: 4, titel: 'Tornooi, U8; "groot"\nSTATUS:X', dag: '2027-01-30', uur: '09:30', tot: '12:00', plaats: 'Brugge '.repeat(20), afgelast: false }
    const t = icsVan(b, 'https://k.be/agenda', new Date('2026-12-25T08:00:00.123Z'))
    expect(t).toContain('DTSTART;TZID=Europe/Brussels:20270130T093000')
    expect(t).toContain('DTEND;TZID=Europe/Brussels:20270130T120000')
    expect(t).toContain('DTSTAMP:20261225T080000Z')
    expect(t).toContain('SUMMARY:Tornooi\\, U8\\; "groot"\\nSTATUS:X')
    expect(t.split('\r\n').every((r) => new TextEncoder().encode(r).length <= 75)).toBe(true)
    expect(icsVan({ ...b, uur: null, afgelast: true }, '', new Date())).toMatch(/DTSTART;VALUE=DATE:20270130[\s\S]*STATUS:CANCELLED/)
  })
})

describe('winkel', () => {
  const { artikelen, verzending } = metPrijzen([{ code: 'bal-4000', prijs: 119.95 }, { code: 'bal-2500', voorraad: true }, { code: 'onbekend', prijs: 1 }])
  it('de federatie past prijs en voorraad aan, de rest blijft', () => {
    expect(artikelen.find((a) => a.code === 'bal-4000')).toMatchObject({ prijs: 119.95, voorraad: true })
    expect(artikelen.find((a) => a.code === 'bal-2500')).toMatchObject({ prijs: 85, voorraad: true })
    expect([artikelen.length, verzending]).toEqual([7, 10])
  })
  it('de prijs komt nooit van wie bestelt', () => {
    expect(maakLijnen({ 'bal-4000': 2, 'bal-0800': 0 }, artikelen)).toEqual([{ code: 'bal-4000', naam: 'Krachtbal 4 kg', prijs: 119.95, aantal: 2 }])
    for (const fout of [{}, { 'bal-4000': -1 }, { 'bal-4000': 1.5 }, { 'bal-4000': 51 }, { gratis: 1 }, null, 'x']) expect(maakLijnen(fout, artikelen)).toBeNull()
    expect(maakLijnen({ 'bal-2500': 1 }, metPrijzen([]).artikelen)).toBeNull()
  })
  it('rekent op de cent', () => {
    expect(totaalVan([{ aantal: 3, prijs: 119.95 }, { aantal: 1, prijs: 0.1 }], 10)).toBe(399.95)
    expect(statusNaam('klaar', 'verzenden')).toBe('Verzonden')
  })
})
