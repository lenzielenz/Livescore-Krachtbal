// @vitest-environment node

import { PDFDocument } from 'pdf-lib'
import QRCode from 'qrcode'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { attestKlaarmaken, soortVan } from '@/lib/attest-bestand'
import { codeInhoud, scherpte, zichtUit } from '@/lib/attest-zicht'
import { blancoQrs, kaartCode, kaartLink, kaartQrs, leesKaartCode, leesQrTekst } from '@/lib/medische-kaart-code'
import { HANDTEKENING, MERKEN, ONTVANGEN, PAGINA, QR, QR_ONDER, type Rect, STEMPEL, VAKJES } from '@/lib/medische-kaart-layout'
import { scanKaart, splitsAttesten } from '@/lib/medische-kaart-scan'
import { blancoAttest, generateMedischeKaartPdf } from '@/lib/submit/pdf-medische-kaart'

import { attestFoto } from '../fixtures/attest-foto'

process.env.PAYLOAD_SECRET ||= 'test-geheim-medische-kaart'

/** Een "gsm-foto" van een kaart: wit blad met de QR, een stuk tafel errond, scheef, wazig, JPEG. */
async function fotoVan(link: string, o: { hoek?: number; qrPx?: number; blur?: number } = {}): Promise<Buffer> {
  const qr = await QRCode.toBuffer(link, { errorCorrectionLevel: 'M', margin: 2, width: o.qrPx ?? 420 })
  const blad = await sharp({ create: { width: 2100, height: 2970, channels: 3, background: '#f4f1ea' } })
    .composite([
      { input: qr, left: 1500, top: 180 },
      { input: Buffer.from('<svg width="1200" height="120"><text x="0" y="80" font-size="80">MEDISCHE KAART</text></svg>'), left: 150, top: 200 },
    ])
    .png()
    .toBuffer()
  let p = sharp(blad).rotate(o.hoek ?? 6, { background: '#5a4632' }).resize({ width: 3000 })
  if (o.blur) p = p.blur(o.blur)
  return p.jpeg({ quality: 72 }).toBuffer()
}

describe('medische kaart: code', () => {
  it('ondertekend, terug te lezen uit code, link en overgetikte varianten', () => {
    const c = kaartCode(4711)
    expect(c).toMatch(/^K[0-9A-Z]+-[0-9A-HJKMNP-TV-Z]{8}$/)
    expect(leesKaartCode(c)).toBe(4711)
    expect(leesKaartCode(kaartLink('https://livescore.roodgries.be/', 4711))).toBe(4711)
    expect(leesKaartCode(`  ${c.toLowerCase().replace('-', ' ')} `)).toBe(4711)
    expect(leesKaartCode(c.replace(/0/g, 'O').replace(/1/g, 'I'))).toBe(4711)
  })

  it('een vervalste of andere code wijst niemand aan', () => {
    const c = kaartCode(4711)
    // Ander dossiernummer met de handtekening van 4711: geweigerd.
    expect(leesKaartCode(`K${(4712).toString(36).toUpperCase()}-${c.split('-')[1]}`)).toBeNull()
    expect(leesKaartCode(c, 'ander-geheim')).toBeNull()
    expect(leesKaartCode('https://example.com/k/KABC')).toBeNull()
    expect(leesKaartCode('')).toBeNull()
  })
})

describe('medische kaart: QR lezen uit wat iemand oplaadt', () => {
  const link = kaartLink('https://livescore.roodgries.be', 1234)

  it('een scheve, wazige gsm-foto', async () => {
    expect(await scanKaart(await fotoVan(link, { hoek: 8, blur: 1.2 }), 'image/jpeg')).toMatchObject({ playerId: 1234 })
  }, 30_000)

  it('een kleine QR in een grote foto', async () => {
    expect(await scanKaart(await fotoVan(link, { qrPx: 260, hoek: -4 }), 'image/jpeg')).toMatchObject({ playerId: 1234 })
  }, 30_000)

  it('een scan als PDF (JPEG per blad)', async () => {
    const pdf = await PDFDocument.create()
    const jpg = await pdf.embedJpg(await fotoVan(link, { hoek: 1 }))
    pdf.addPage([595, 842]).drawImage(jpg, { x: 0, y: 0, width: 595, height: 842 })
    expect(await scanKaart(Buffer.from(await pdf.save()), 'application/pdf')).toMatchObject({ playerId: 1234 })
  }, 30_000)

  it('geen kaart, of iets dat geen beeld is: null, geen fout', async () => {
    const leeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#ffffff' } }).jpeg().toBuffer()
    expect(await scanKaart(leeg, 'image/jpeg')).toBeNull()
    expect(await scanKaart(Buffer.from('geen beeld'), 'image/png')).toBeNull()
    expect(await scanKaart(Buffer.from('%PDF-kapot'), 'application/pdf')).toBeNull()
    // Een andere QR (bv. een reclame) wijst niemand aan.
    expect(await scanKaart(await fotoVan('https://example.com/promo'), 'image/jpeg')).toBeNull()
  }, 30_000)
})

describe('medische kaart: PDF', () => {
  it('één blad per lid, met tekens buiten WinAnsi zonder crash', async () => {
    const k = (id: number, naam: string) => ({
      playerId: id,
      naam,
      geboortedatum: '12/03/2011',
      club: 'KBC Ŝtad – “Test”',
      vergunningsnummer: 'V-2026-0042',
      categorie: 'Miniemen',
      seizoen: '2026-2027',
      code: kaartCode(id),
      qr: kaartQrs('https://livescore.roodgries.be', id),
    })
    const bytes = await generateMedischeKaartPdf([k(1, 'Zoë Ğül ✓'), k(2, 'Jan Peeters')])
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(2)
  })
})

const BASIS = 'https://livescore.roodgries.be'
/** Hoeveel blokjes breed is deze code met het zwaarste foutherstel? */
const maten = (t: string) => (QRCode as unknown as { create: (t: string, o: object) => { modules: { size: number } } }).create(t, { errorCorrectionLevel: 'H' }).modules.size

describe('de twee QR-codes op het blad', () => {
  it('zeggen wie, welke van de twee, en of het blad van een club is', () => {
    const [boven, onder] = kaartQrs(BASIS, 4711)
    expect(leesQrTekst(boven)).toEqual({ playerId: 4711, clubId: null, blad: 2, plek: 'boven' })
    expect(leesQrTekst(onder)).toEqual({ playerId: 4711, clubId: null, blad: 2, plek: 'onder' })
    const [b1, b2] = blancoQrs(BASIS, 12)
    expect(leesQrTekst(b1)).toEqual({ playerId: null, clubId: 12, blad: 2, plek: 'boven' })
    expect(leesQrTekst(b2)).toEqual({ playerId: null, clubId: 12, blad: 2, plek: 'onder' })
    expect(leesQrTekst(blancoQrs(BASIS, null)[0])).toMatchObject({ playerId: null, clubId: null })
  })
  it('een papier van vroeger blijft gelden; iets anders is niet van ons', () => {
    expect(leesQrTekst(kaartLink(BASIS, 4711))).toEqual({ playerId: 4711, clubId: null, blad: 1, plek: 'boven' })
    expect(leesQrTekst(`${BASIS}/attest`)).toEqual({ playerId: null, clubId: null, blad: 1, plek: 'boven' })
    expect(leesQrTekst(`${BASIS}/attest?club=12`)).toMatchObject({ playerId: null, clubId: 12 })
    for (const t of ['https://example.com/promo', `${BASIS}/k/K3MZ-AAAAAAAA`, `${BASIS}/B/`, '']) expect(leesQrTekst(t), t).toBeNull()
  })
  it('met het zwaarste foutherstel blijven ze even grof als vroeger (33 blokjes), ook voor lid 1 000 000', () => {
    for (const id of [1, 4711, 1_000_000]) for (const t of kaartQrs(BASIS, id)) expect(maten(t), t).toBeLessThanOrEqual(33)
  })
  it('niets op het blad ligt over iets anders, en alles valt binnen de pagina', () => {
    const alles: [string, Rect][] = [['QR', QR], ['QR onder', QR_ONDER], ['stempel', STEMPEL], ['handtekening', HANDTEKENING], ['ontvangen', ONTVANGEN], ...Object.entries(VAKJES), ...MERKEN.map((m, i): [string, Rect] => [`merk ${i}`, m])]
    for (const [i, [a, p]] of alles.entries()) {
      expect(p.x >= 0 && p.y >= 0 && p.x + p.b <= PAGINA.b && p.y + p.h <= PAGINA.h, a).toBe(true)
      for (const [b, q] of alles.slice(i + 1)) expect(p.x < q.x + q.b && q.x < p.x + p.b && p.y < q.y + q.h && q.y < p.y + p.h, `${a} over ${b}`).toBe(false)
    }
    // Een blad dubbel of in drie geplooid: geen vouw door een code.
    for (const v of [99, 148.5, 198]) for (const q of [QR, QR_ONDER]) expect(v > q.y && v < q.y + q.h).toBe(false)
  })
})

describe('wat er misgaat op papier, leest het systeem toch', () => {
  const lees = async (o: Partial<Parameters<typeof attestFoto>[0]>) => {
    const r = await scanKaart(await attestFoto({ geschikt: true, nietHoger: false, hoek: 3, ...o }), 'image/jpeg')
    return [r?.playerId, r?.lezing?.uitlijning, r?.lezing?.vakjes.geschikt.aangekruist, r?.lezing?.vakjes.nietHoger.aangekruist]
  }
  const goed = [4242, 'merken', true, false]
  it('een duim over de bovenste code, een stempel erop, via WhatsApp', async () => {
    expect(await lees({ bedekt: [{ x: 150, y: 24, b: 38, h: 38 }] })).toEqual(goed)
    expect(await lees({ bedekt: [{ x: 160, y: 30, b: 14, h: 14, kleur: '#2a3a8a' }], whatsapp: true })).toEqual(goed)
    expect(await lees({ bedekt: [{ x: 16, y: 240, b: 44, h: 42 }] })).toEqual(goed)
  }, 60_000)
  it('een hoek buiten beeld of onder een duim; ondersteboven; liggend', async () => {
    expect(await lees({ bedekt: [{ x: 0, y: 270, b: 30, h: 27 }] })).toEqual(goed)
    expect(await lees({ hoek: 0, kap: { rechts: 0.08 } })).toEqual(goed)
    expect(await lees({ hoek: 181 })).toEqual(goed)
    expect(await lees({ hoek: 92 })).toEqual(goed)
  }, 60_000)
  it('een half blad: het lid is gekend, maar niet zeker genoeg om vanzelf goed te keuren', async () => {
    expect((await lees({ hoek: 1, kap: { onder: 0.4 } })).slice(0, 2)).toEqual([4242, 'qr'])
  }, 60_000)
  it('de arts vergat zijn stempel of handtekening', async () => {
    const r = async (o: object) => (await scanKaart(await attestFoto({ geschikt: true, nietHoger: false, hoek: 4, ...o }), 'image/jpeg'))?.lezing
    expect(await r({})).toMatchObject({ stempel: true, handtekening: true })
    expect(await r({ zonderStempel: true })).toMatchObject({ stempel: false, handtekening: true })
    expect(await r({ zonderStempel: true, zonderHandtekening: true, bol: 6, schaduw: true })).toMatchObject({ stempel: false, handtekening: false })
  }, 60_000)
  it('een papier van vroeger (één code)', async () => {
    expect(await lees({ oud: true })).toEqual(goed)
    expect(await lees({ oud: true, hoek: -8, whatsapp: true, schaduw: true })).toEqual(goed)
  }, 60_000)
})

describe('een bestand is een bestand', () => {
  it('kijkt naar de inhoud, niet naar de naam of het type', async () => {
    const jpg = await sharp({ create: { width: 60, height: 80, channels: 3, background: '#fff' } }).jpeg().toBuffer()
    expect(soortVan(jpg)).toBe('image/jpeg')
    expect(await attestKlaarmaken(new File([new Uint8Array(jpg)], 'scan', { type: 'application/octet-stream' }))).toMatchObject({ ok: true, bestand: { type: 'image/jpeg' } })
    expect(soortVan(Buffer.from('....ftypheic'))).toBe('heic')
    expect(await attestKlaarmaken(new File(['hallo'], 'x.jpg', { type: 'image/jpeg' }))).toMatchObject({ ok: false })
    expect(await attestKlaarmaken(null)).toMatchObject({ ok: false })
  })
  it('een foto van een zware gsm wordt handelbaar', async () => {
    const ruis = Buffer.alloc(5200 * 3900 * 3)
    for (let i = 0, z = 7; i < ruis.length; i++) ruis[i] = (z = (z * 1103515245 + 12345) & 0x7fffffff) % 256
    const groot = await sharp(ruis, { raw: { width: 5200, height: 3900, channels: 3 } }).jpeg({ quality: 90 }).toBuffer()
    const r = await attestKlaarmaken(new File([new Uint8Array(groot)], 'groot.jpg', { type: 'image/jpeg' }))
    expect(r.ok && (await sharp(Buffer.from(await r.bestand.arrayBuffer())).metadata()).width).toBe(3600)
  }, 60_000)
})

describe('een hele stapel in één PDF', () => {
  it('elk blad wordt een eigen attest; lege achterkanten vallen weg; wie dubbel in de scanner zat, één keer', async () => {
    const doc = await PDFDocument.create()
    for (const playerId of [11, 22, 11]) {
      const im = await doc.embedJpg(await attestFoto({ geschikt: true, nietHoger: false, hoek: 1, playerId }))
      doc.addPage([595, 842]).drawImage(im, { x: 0, y: 0, width: 595, height: 842 })
      doc.addPage([595, 842])
    }
    doc.addPage([595, 842]).drawText('Attest van dokter Arts voor Jan', { x: 60, y: 600, size: 26 })
    const delen = await splitsAttesten(new File([new Uint8Array(await doc.save())], 'scan.pdf', { type: 'application/pdf' }))
    expect(delen.map((d) => d.scan?.playerId ?? null)).toEqual([11, 22, null])
    const bladen = await Promise.all(delen.map(async (d) => (await PDFDocument.load(await d.bestand.arrayBuffer())).getPageCount()))
    expect(bladen).toEqual([2, 1, 1])
  }, 120_000)
  it('ons eigen blad, rechtstreeks uit de computer', async () => {
    const pdf = Buffer.from(await generateMedischeKaartPdf([blancoAttest(BASIS, '2026-2027', { id: 12, naam: 'KBC' })]))
    expect(await scanKaart(pdf, 'application/pdf')).toMatchObject({ playerId: null, blanco: true, clubId: 12, anderen: 0, lezing: { uitlijning: 'merken' } })
  }, 60_000)
})

describe('de camera zegt wat te doen', () => {
  const [boven, onder] = kaartQrs(BASIS, 4242)
  // Een blad van zo groot, linksboven op (x, y), recht van boven gezien in een beeld van 1080 × 1920.
  const code = (tekst: string, vak: Rect, x: number, y: number, mm: number) => {
    const m = (vak.b / 37) * 2
    const p = (a: number, b: number) => ({ x: x + a * mm, y: y + b * mm })
    return { tekst, linksboven: p(vak.x + m, vak.y + m), rechtsboven: p(vak.x + vak.b - m, vak.y + m), linksonder: p(vak.x + m, vak.y + vak.h - m), rechtsonder: p(vak.x + vak.b - m, vak.y + vak.h - m) }
  }
  const beeld = (x: number, y: number, mm: number) => [code(boven, QR, x, y, mm), code(onder, QR_ONDER, x, y, mm)]
  it('goed, te dicht, te ver, een ander lid, een reclamecode, twee bladen', () => {
    expect(zichtUit(beeld(60, 200, 4.5), 1080, 1920, kaartCode(4242), 'Kaat K.')).toEqual({ toon: 'goed', tekst: 'Kaat K. herkend, houd stil' })
    expect(zichtUit(beeld(60, 200, 4.5).slice(0, 1), 1080, 1920).toon).toBe('goed')
    expect(zichtUit(beeld(-300, 100, 6), 1080, 1920).tekst).toMatch(/verder/)
    expect(zichtUit(beeld(300, 600, 2), 1080, 1920).tekst).toMatch(/dichter/)
    expect(zichtUit(beeld(60, 200, 4.5), 1080, 1920, kaartCode(7)).toon).toBe('fout')
    expect(zichtUit([{ ...beeld(60, 200, 4.5)[0]!, tekst: 'https://example.com' }], 1080, 1920).toon).toBe('fout')
    expect(zichtUit([...beeld(60, 200, 2), code(kaartQrs(BASIS, 7)[0], QR, 500, 200, 2)], 1080, 1920).tekst).toBe('Eén blad per foto')
    expect(zichtUit([], 1080, 1920).toon).toBe('zoek')
  })
  it('kent dezelfde codes als de server', () => {
    expect(codeInhoud(onder)).toEqual({ persoonlijk: kaartCode(4242), vak: QR_ONDER })
    expect(codeInhoud(blancoQrs(BASIS, 12)[0])).toEqual({ persoonlijk: null, vak: QR })
    expect(codeInhoud(`${BASIS}/attest`)?.persoonlijk).toBeNull()
    expect(codeInhoud(`${BASIS}/attesten-lijst`)).toBeNull()
  })
  it('een scherp beeld wint van een wazig', async () => {
    const f = async (blur: number) => {
      const p = sharp(await attestFoto({ geschikt: true, nietHoger: false, hoek: 0, breedte: 600 })).greyscale()
      const { data, info } = await (blur ? p.blur(blur) : p).raw().toBuffer({ resolveWithObject: true })
      return scherpte(new Uint8Array(data), info.width, info.height)
    }
    expect(await f(0)).toBeGreaterThan((await f(2)) * 2)
  }, 30_000)
})
