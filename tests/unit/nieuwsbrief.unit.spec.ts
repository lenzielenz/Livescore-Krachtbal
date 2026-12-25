import { describe, expect, it } from 'vitest'

import { type Brief, briefHtml, briefTekst, heeftInhoud, leesBlokken, leesMail, leesMails, opKleur, UITLINK } from '@/lib/nieuwsbrief'

const brief = (delen: Brief['delen'], x: Partial<Brief> = {}): Brief => ({ afzender: 'KBK <Torhout>', logo: null, kleur: '#c00000', onderwerp: 'Winter "2026"', datum: '25 december 2026', delen, ...x })

describe('nieuwsbrief', () => {
  it('leest enkel blokken die kloppen', () => {
    expect(
      leesBlokken([{ id: 'a', k: 'tekst', t: 'x' }, { id: 'a', k: 'tekst', t: 'dubbel' }, { id: 'b', k: 'uitslagen', dagen: 900 }, { id: 'c', k: 'nieuws', nieuws: '4' }, { id: 'd', k: 'raar' }, { id: '<x>', k: 'tekst' }, null]),
    ).toEqual([{ id: 'a', k: 'tekst', t: 'x' }, { id: 'b', k: 'uitslagen', dagen: 31 }])
    expect(leesBlokken({})).toEqual([])
  })

  it('adressen uit een geplakte lijst', () => {
    expect(leesMails('An Peeters <An@X.be>, bo@y.be;bo@y.be\n"c@z.co.uk" niks@ @niks geen')).toEqual(['an@x.be', 'bo@y.be', 'c@z.co.uk'])
    expect(['a@b', 'a b@c.be', 'a@b.be\r\nBcc: x@y.be', ''].map(leesMail)).toEqual([null, null, null, null])
  })

  it('de mail is veilig, met volledige adressen en de uitschrijflink', () => {
    const h = briefHtml(
      brief([
        { k: 'tekst', t: '## Dag\n<script>x</script>\n\n[clubs](/clubs) [fout](javascript:1)' },
        { k: 'nieuws', titel: 'Een & ander', intro: '', url: '/nieuws/4', foto: '/api/media/file/a.jpg' },
        { k: 'knop', t: 'Klik', url: 'javascript:alert(1)' },
        { k: 'knop', t: 'Schrijf in', url: '/nieuwsbrief' },
        { k: 'lijst', titel: 'Uitslagen', rijen: [{ thuis: 'A', uit: 'B', reeks: '1NAH', wanneer: 'za 19 dec', score: '12-9' }], meer: '/live' },
        { k: 'lijst', titel: 'Leeg', rijen: [], meer: '/live' },
      ]),
      'https://k.be',
    )
    expect(h).not.toMatch(/<script|javascript:|Leeg|<Torhout>/)
    for (const s of ['https://k.be/clubs', 'https://k.be/nieuws/4', 'https://k.be/api/media/file/a.jpg', 'https://k.be/nieuwsbrief', '12-9', 'KBK &lt;Torhout&gt;', UITLINK]) expect(h).toContain(s)
    expect(briefTekst(brief([{ k: 'tekst', t: '**Dag** [clubs](/clubs)' }]), 'https://k.be')).toContain('Dag clubs (https://k.be/clubs)')
  })

  it('een lichte clubkleur blijft leesbaar', () => {
    expect([opKleur('#ffe600'), opKleur('#0a2a6b')]).toEqual(['#0b1220', '#ffffff'])
    expect(briefHtml(brief([{ k: 'tekst', t: '[x](/y)' }], { kleur: '#ffe600' }), '')).toContain('color:#1f5fbf')
    expect(briefHtml(brief([], { kleur: 'red;}' }), '')).not.toContain('red;}')
  })

  it('een lege brief gaat niet weg', () => {
    expect(heeftInhoud([{ k: 'tekst', t: '  ' }, { k: 'lijst', titel: 'x', rijen: [], meer: '' }])).toBe(false)
    expect(heeftInhoud([{ k: 'tekst', t: 'Dag' }])).toBe(true)
  })
})
