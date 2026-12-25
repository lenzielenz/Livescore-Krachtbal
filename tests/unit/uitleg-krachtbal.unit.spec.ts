import { describe, expect, it } from 'vitest'

import { PAGINA_ICONEN, slugVan, STANDAARD, voegSamen } from '@/lib/paginas'
import { oordeel, PER_RONDE, ronde, VRAGEN } from '@/lib/quiz'
import { LEEFTIJDEN, speelkaart, TAFERELEN, VELD } from '@/lib/spel-uitleg'
import { tekstNaarHtml, veiligAdres } from '@/lib/tekst-html'

describe('uitleg van de sport', () => {
  it('elk beeld is volledig, en de bal start waar hij lag', () => {
    for (const t of TAFERELEN) {
      let ligt = t.beelden[0]!.bal.van
      for (const b of t.beelden) {
        expect([b.a.length, b.b.length]).toEqual([4, 4])
        expect(b.bal.van, `${t.k}: de bal verspringt`).toEqual(ligt)
        ligt = b.bal.naar
        for (const [x, y] of [...b.a, ...b.b]) {
          expect(x >= 0 && x <= VELD.l && y >= 0 && y <= VELD.b, `${t.k}: speler buiten het veld`).toBe(true)
        }
      }
    }
  })

  it('het doelpunt valt in het doelgebied, na drie worpen, en worp 2 is over de middellijn', () => {
    const worpen = TAFERELEN.find((t) => t.k === 'scoren')!.beelden.filter((b) => b.worp)
    expect(worpen.map((b) => b.worp)).toEqual([1, 2, 3])
    expect(worpen[1]!.bal.naar[0]).toBeGreaterThan(VELD.midden)
    expect(worpen[2]!.bal.van[0]).toBeLessThanOrEqual(VELD.vrijB)
    expect(worpen[2]!.bal.naar[0]).toBeGreaterThan(VELD.doelB)
  })

  it('de speelkaart volgt de regels van de live telling', () => {
    expect(LEEFTIJDEN.map((l) => speelkaart(l.c, 'heren').gewicht)).toEqual(['800 g', '800 g', '1 kg', '2 kg', '2,5 kg', '3 kg', '4 kg', '4 kg'])
    expect(LEEFTIJDEN.map((l) => speelkaart(l.c, 'dames').gewicht)).toEqual(['800 g', '800 g', '1 kg', '1 kg', '1,5 kg', '2 kg', '2 kg', '2 kg'])
    expect(speelkaart('U14', 'heren')).toMatchObject({ worpen: 4, helft: 20 })
    expect(speelkaart('U16', 'heren')).toMatchObject({ worpen: 3, helft: 20 })
    expect(speelkaart('senioren', 'dames')).toMatchObject({ worpen: 3, helft: 25 })
    expect(speelkaart('U8', 'dames').helft).toBeNull()
  })
})

describe('quiz', () => {
  it('elke vraag heeft drie verschillende antwoorden en een eigen sleutel', () => {
    expect(new Set(VRAGEN.map((v) => v.k)).size).toBe(VRAGEN.length)
    for (const v of VRAGEN) expect(new Set(v.a).size, v.k).toBe(3)
  })

  it('een ronde schudt de antwoorden maar houdt het juiste bij', () => {
    for (const n of ['start', 'kenner'] as const) {
      const r = ronde(n)
      expect(r).toHaveLength(PER_RONDE)
      expect(new Set(r.map((x) => x.vraag.k)).size).toBe(PER_RONDE)
      for (const x of r) {
        expect(x.vraag.n).toBe(n)
        expect(x.keuzes[x.juist]).toBe(x.vraag.a[0])
      }
    }
    expect(oordeel(10, 10)).not.toBe(oordeel(9, 10))
  })
})

describe("infopagina's", () => {
  it('de standaard is volledig en elk intern adres begint met een schuine streep', () => {
    for (const p of STANDAARD) {
      expect(slugVan(p.slug)).toBe(p.slug)
      expect(PAGINA_ICONEN).toContain(p.icoon)
      expect(tekstNaarHtml(p.tekst)).not.toContain('href="undefined"')
    }
  })

  it('de tekst van de federatie wint, haar eigen pagina komt erachter', () => {
    const l = voegSamen([
      { slug: 'tarieven', titel: 'Prijzen', tekst: 'x', zichtbaar: false },
      { slug: 'ouders', titel: 'Voor ouders', tekst: 'y', icoon: 'bestaat-niet' },
    ])
    expect(l).toHaveLength(STANDAARD.length + 1)
    expect(l.find((p) => p.slug === 'tarieven')).toMatchObject({ titel: 'Prijzen', zichtbaar: false, aangepast: true, eigen: false })
    expect(l.at(-1)).toMatchObject({ slug: 'ouders', eigen: true, icoon: 'info' })
  })

  it('maakt een net adres van een titel', () => {
    expect(slugVan('  Ouders & jeugd: één plan! ')).toBe('ouders-jeugd-een-plan')
  })
})

describe('tekst naar html', () => {
  it('laat nooit html of een gevaarlijke link van de schrijver door', () => {
    const h = tekstNaarHtml('<script>x</script> <img src=x onerror=y>\n\n[klik](javascript:alert(1)) ![p](https://x.be/a.png)')
    expect(h).not.toMatch(/<script|<img|javascript:/)
    expect(h).toContain('&lt;script&gt;')
    expect(h).toContain('klik')
  })

  it('kent koppen, lijsten, tabellen en veilige links', () => {
    const h = tekstNaarHtml('## Kop\n\n- a\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n[in](/clubs) [uit](https://krachtbal.be)')
    expect(h).toMatch(/<h2>Kop<\/h2>/)
    expect(h).toMatch(/<table>/)
    expect(h).toContain('<a href="/clubs">in</a>')
    expect(h).toContain('rel="noopener noreferrer">uit</a>')
    expect(tekstNaarHtml('[in](/clubs)', 'https://x.be')).toContain('href="https://x.be/clubs"')
  })

  it('weigert vreemde adressen', () => {
    expect(['//evil.be', 'data:text/html,x', 'javascript:1', 'ftp://x', '/\\evil.be'].map(veiligAdres)).toEqual([null, null, null, null, null])
    expect(veiligAdres('mailto:info@krachtbal.be')).toBe('mailto:info@krachtbal.be')
    expect(veiligAdres('tel:1712')).toBe('tel:1712')
  })
})
