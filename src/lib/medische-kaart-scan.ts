import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

import jsQR from 'jsqr'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'

import { withLock } from './async-mutex'
import { leesQrTekst, type QrInhoud } from './medische-kaart-code'
import { QR, QR_ONDER, QR_OUD, type Rect } from './medische-kaart-layout'
import { type AttestLezing, leesAttest, type Punt, type QrLigging } from './medische-kaart-lezen'

// De QR van de medische kaart lezen uit wat iemand oplaadt: een foto met de gsm (scheef, met schaduw, een stuk tafel
// errond, een duim erop), een scan, of een PDF met een hele stapel. Lukt het, dan weet het systeem bij welk lid het
// attest hoort (lib/medische-kaart-code.ts). Lukt het niet, dan is dat geen fout: het attest wordt bewaard bij het
// lid dat de gebruiker koos, of gaat blanco naar de club — enkel een kaart van een ANDER lid wordt geweigerd.
//
// Zo sterk mogelijk, in volgorde van moeite:
//   1. ZXing (dezelfde lezer als in veel scanner-apps, als WebAssembly) op een ruim formaat;
//   2. lukt dat niet: groter, kleiner, met opgehaald contrast, verscherpt of verzacht;
//   3. als laatste jsQR, die af en toe leest wat ZXing laat liggen.
// Een PDF wordt blad per blad getekend met PDFium (de PDF-motor van Chrome): zo maakt het niet uit welke scanner of
// app hem maakte. Alles loopt één per één: een grote foto kost geheugen, twintig tegelijk te veel.

/**
 * `playerId`: het lid uit de QR van een persoonlijk attest. `blanco`: de QR van een blanco attest (geen lid; `clubId`
 * als het blad van een club is). `anderen`: op hoeveel andere leden dit bestand ook nog slaat. Null: geen QR van ons.
 */
export type ScanUitkomst = { playerId: number | null; blanco: boolean; clubId: number | null; anderen: number; lezing: AttestLezing | null } | null

/** Op dit formaat lezen we de aankruisvakjes (een vakje van 8 mm is dan ±60 px breed). */
const LEES_BREEDTE = 2000
/** Groter pakken we een foto niet uit: een QR die dan nog niet leesbaar is, is het nooit. */
const FOTO_MAAT = 3600
const MAX_PIXELS = 120_000_000
/** Hoogstens zoveel bladen uit één PDF. */
export const MAX_BLADEN = 80

// ── De lezers (één keer laden, van schijf — nooit van een externe server) ───────────────────────────────

const nodig = createRequire(path.join(process.cwd(), 'package.json'))
/** Het WebAssembly-bestand van ZXing; ook de camera in de browser haalt het bij ons (api/attest/lezer). */
export const zxingWasm = async (): Promise<ArrayBuffer> => {
  const b = await readFile(nodig.resolve('zxing-wasm/reader/zxing_reader.wasm'))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

type Zxing = typeof import('zxing-wasm/reader')
let zxing: Promise<Zxing> | null = null
const laadZxing = () =>
  (zxing ??= (async () => {
    const z = await import('zxing-wasm/reader')
    await z.prepareZXingModule({ overrides: { wasmBinary: await zxingWasm() }, fireImmediately: true })
    return z
  })().catch((err) => {
    zxing = null
    throw err
  }))

// ── De QR-codes in één beeld ───────────────────────────────────────────────────────────────────────────

type Gevonden = QrInhoud & { ligging: QrLigging }

const vakVan = (q: QrInhoud): Rect => (q.blad === 1 ? QR_OUD : q.plek === 'onder' ? QR_ONDER : QR)

/** Een beeld in grijswaarden. Eén keer uitgepakt en dan telkens verkleind: een foto openen kost het meeste tijd. */
type Grijsbeeld = { data: Buffer; b: number; h: number }

const naarGrijs = async (p: sharp.Sharp): Promise<Grijsbeeld> => {
  const { data, info } = await p.greyscale().raw().toBuffer({ resolveWithObject: true })
  return { data, b: info.width, h: info.height }
}
const vanGrijs = (g: Grijsbeeld) => sharp(g.data, { raw: { width: g.b, height: g.h, channels: 1 } })
const klein = (p: sharp.Sharp, maat: number) => p.resize({ width: maat, height: maat, fit: 'inside', withoutEnlargement: true })

/** Grijs → RGBA, wat de lezers willen. */
function rgba(g: Grijsbeeld): Uint8ClampedArray<ArrayBuffer> {
  const n = g.b * g.h
  const uit = new Uint8ClampedArray(n * 4)
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    uit[k] = uit[k + 1] = uit[k + 2] = g.data[i]!
    uit[k + 3] = 255
  }
  return uit
}

/**
 * Overal even licht: elk punt tegenover hoe licht het papier daar is. Een schaduw over de helft van het blad, of een
 * lamp in de hoek, valt zo weg.
 */
async function evenLicht(g: Grijsbeeld): Promise<Grijsbeeld> {
  const achter = await vanGrijs({ ...g, data: await vanGrijs(g).resize(48, 48, { fit: 'fill' }).blur(1.5).raw().toBuffer(), b: 48, h: 48 }).resize(g.b, g.h, { fit: 'fill' }).greyscale().raw().toBuffer()
  const data = Buffer.alloc(g.data.length)
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, (g.data[i]! * 190) / Math.max(achter[i]!, 1))
  return { ...g, data }
}

async function metZxing(g: Grijsbeeld): Promise<Gevonden[]> {
  const { readBarcodes } = await laadZxing()
  const beeld = { data: rgba(g), width: g.b, height: g.h, colorSpace: 'srgb' } as unknown as ImageData
  const r = await readBarcodes(beeld, { formats: ['QRCode'], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 8 })
  return r.flatMap((x) => {
    const inhoud = x.isValid ? leesQrTekst(x.text) : null
    if (!inhoud) return []
    const s = (q: Punt): Punt => ({ x: q.x / g.b, y: q.y / g.h })
    const { topLeft, topRight, bottomLeft, bottomRight } = x.position
    return [{ ...inhoud, ligging: { linksboven: s(topLeft), rechtsboven: s(topRight), linksonder: s(bottomLeft), rechtsonder: s(bottomRight), versie: Number(x.version) || 4, vak: vakVan(inhoud) } }]
  })
}

async function metJsQr(g: Grijsbeeld): Promise<Gevonden[]> {
  const qr = jsQR(rgba(g), g.b, g.h, { inversionAttempts: 'dontInvert' })
  const inhoud = qr?.data ? leesQrTekst(qr.data) : null
  if (!qr || !inhoud) return []
  const s = (q: Punt): Punt => ({ x: q.x / g.b, y: q.y / g.h })
  const l = qr.location
  return [{ ...inhoud, ligging: { linksboven: s(l.topLeftCorner), rechtsboven: s(l.topRightCorner), linksonder: s(l.bottomLeftCorner), rechtsonder: s(l.bottomRightCorner), versie: qr.version, vak: vakVan(inhoud) } }]
}

/** De pogingen, van snel naar moeizaam. Bij de eerste die iets van ons vindt, stoppen we. Allemaal samen: ±1,5 s. */
const POGINGEN: ((op: (maat: number) => sharp.Sharp) => Promise<Gevonden[]>)[] = [
  async (op) => metZxing(await naarGrijs(op(2200))),
  async (op) => metZxing(await naarGrijs(op(1300).normalise())),
  async (op) => metZxing(await naarGrijs(op(FOTO_MAAT))),
  // Zwak of ongelijk licht.
  async (op) => metZxing(await evenLicht(await naarGrijs(op(1800)))),
  // Ruis (hoge ISO, zware compressie): eerst verzachten. Bewogen of wazig: verscherpen.
  async (op) => metZxing(await naarGrijs(op(1600).median(3).normalise())),
  async (op) => metZxing(await naarGrijs(op(1600).sharpen({ sigma: 3, m1: 0, m2: 6 }))),
  async (op) => metZxing(await naarGrijs(op(900).normalise())),
  async (op) => metJsQr(await naarGrijs(op(1400))),
]

async function zoekQrs(g: Grijsbeeld): Promise<Gevonden[]> {
  const op = (maat: number) => klein(vanGrijs(g), maat)
  let laatste: unknown = null
  let gelukt = false
  for (const poging of POGINGEN) {
    try {
      const r = await poging(op)
      gelukt = true
      if (r.length) return r
    } catch (err) {
      laatste = err
    }
  }
  // Niets gevonden is geen fout; een lezer die niet laadt wel (anders zou elk attest stil "blanco" worden).
  if (!gelukt && laatste) console.error('[attest] de QR-lezer werkt niet:', (laatste as Error).message)
  return []
}

/** De vakjes lezen op een vast, ruim formaat — los van het formaat waarop de QR-codes gevonden werden. */
async function leesVakjes(g: Grijsbeeld, codes: Gevonden[]): Promise<AttestLezing | null> {
  try {
    const l = await naarGrijs(klein(vanGrijs(g), LEES_BREEDTE))
    const s = (p: Punt): Punt => ({ x: p.x * l.b, y: p.y * l.h })
    return leesAttest(
      { data: new Uint8Array(l.data.buffer, l.data.byteOffset, l.data.length), b: l.b, h: l.h },
      codes.map(({ ligging: q }) => ({ ...q, linksboven: s(q.linksboven), rechtsboven: s(q.rechtsboven), linksonder: s(q.linksonder), rechtsonder: s(q.rechtsonder) })),
    )
  } catch {
    return null
  }
}

async function leesBeeld(g: Grijsbeeld): Promise<ScanUitkomst> {
  const gevonden = await zoekQrs(g)
  // Een lid gaat voor op een blanco code; staan er meer leden op, dan telt de aanroeper ze (`anderen`).
  const leden = [...new Set(gevonden.flatMap((q) => (q.playerId != null ? [q.playerId] : [])))]
  const eerste = leden.length ? gevonden.find((q) => q.playerId === leden[0])! : gevonden[0]
  if (!eerste) return null
  // De boven- en de onderste code van hetzelfde blad lezen samen; twee bladen op één foto niet.
  const zelfde = gevonden.filter((q) => q.playerId === eerste.playerId && q.clubId === eerste.clubId && q.blad === eerste.blad)
  const perPlek = (p: QrInhoud['plek']) => zelfde.filter((q) => q.plek === p)
  const codes = perPlek('boven').length <= 1 && perPlek('onder').length <= 1 ? zelfde : [eerste]
  // Twee blanco bladen naast elkaar dragen dezelfde code: dan staat de bovenste er twee keer.
  return { playerId: eerste.playerId, blanco: eerste.playerId == null, clubId: eerste.clubId, anderen: Math.max(0, leden.length - 1, perPlek('boven').length - 1), lezing: await leesVakjes(g, codes) }
}

async function beeldVan(invoer: Buffer): Promise<Grijsbeeld | null> {
  try {
    return await naarGrijs(klein(sharp(invoer, { limitInputPixels: MAX_PIXELS, failOn: 'none' }).rotate().flatten({ background: '#fff' }), FOTO_MAAT))
  } catch {
    return null // geen beeld dat sharp kan lezen
  }
}

/** Een blad waar (bijna) niets op staat: de achterkant van een dubbelzijdige scan. */
async function isLeeg(g: Grijsbeeld): Promise<boolean> {
  const { data } = await naarGrijs(klein(vanGrijs(g), 400))
  let donker = 0
  for (const v of data) if (v < 140) donker++
  return donker / data.length < 0.0015
}

export type Blad = { scan: ScanUitkomst; leeg: boolean }

/** Elk blad van een PDF, getekend en gelezen. Een kapotte of beveiligde PDF: een lege lijst. */
async function leesPdf(invoer: Buffer): Promise<Blad[]> {
  const { PDFiumLibrary } = await import('@hyzyla/pdfium')
  // Per PDF opnieuw geladen en daarna weer weg: een grote scan zou zijn geheugen anders de hele dag vasthouden.
  const motor = await PDFiumLibrary.init()
  let doc: Awaited<ReturnType<typeof motor.loadDocument>> | null = null
  try {
    doc = await motor.loadDocument(new Uint8Array(invoer))
    const uit: Blad[] = []
    for (const blad of doc.pages()) {
      if (uit.length >= MAX_BLADEN) break
      try {
        const { originalWidth: b, originalHeight: h } = blad.getOriginalSize()
        const r = await blad.render({ scale: Math.min(6, 2600 / Math.max(b, h, 1)), colorSpace: 'Gray', render: async (o) => o.data })
        const g: Grijsbeeld = { data: Buffer.from(r.data), b: r.width, h: r.height }
        // Een lege achterkant herkennen we eerst: daar hoeft niemand een QR op te zoeken.
        const leeg = await isLeeg(g)
        uit.push({ scan: leeg ? null : await leesBeeld(g), leeg })
      } catch {
        uit.push({ scan: null, leeg: false })
      } finally {
        blad.close()
      }
    }
    return uit
  } catch {
    return []
  } finally {
    doc?.destroy()
    motor.destroy()
  }
}

/** Alle bladen van een PDF samen: het eerste lid dat erop staat, en hoeveel andere er nog in zitten. */
function samen(bladen: Blad[]): ScanUitkomst {
  const scans = bladen.flatMap((b) => (b.scan ? [b.scan] : []))
  const eerste = scans.find((s) => s.playerId != null) ?? scans[0]
  if (!eerste) return null
  const leden = new Set(scans.flatMap((s) => (s.playerId != null ? [s.playerId] : [])))
  return { ...eerste, anderen: Math.max(eerste.anderen, leden.size - 1) }
}

const eenPerEen = <T>(fn: () => Promise<T>) => withLock('attest-scan', fn)

/** Zoekt de QR van een attest in een foto (JPG/PNG/WebP) of een PDF. */
export async function scanKaart(invoer: Buffer, mimetype: string): Promise<ScanUitkomst> {
  return eenPerEen(async () => {
    if (mimetype === 'application/pdf') return samen(await leesPdf(invoer))
    const g = await beeldVan(invoer)
    return g ? leesBeeld(g) : null
  })
}

/**
 * Eén bestand, misschien een hele stapel: een scanner steekt twintig attesten graag in één PDF. Elk blad met een QR
 * wordt een eigen attest, met enkel dat blad erin (niemand krijgt het attest van een ander in zijn dossier). Lege
 * achterkanten vallen weg; een blad zonder leesbare QR blijft apart, zodat het nooit bij het verkeerde lid komt.
 */
export async function splitsAttesten(bestand: File): Promise<{ bestand: File; scan: ScanUitkomst }[]> {
  const data = Buffer.from(await bestand.arrayBuffer())
  if (bestand.type !== 'application/pdf') return [{ bestand, scan: await scanKaart(data, bestand.type) }]
  const bladen = await eenPerEen(() => leesPdf(data))
  if (bladen.length < 2 || !bladen.some((b) => b.scan)) return [{ bestand, scan: samen(bladen) }]
  const groepen: { blz: number[]; scan: ScanUitkomst }[] = []
  bladen.forEach((b, i) => {
    if (b.leeg) return
    // Hetzelfde lid twee keer (een blad dat dubbel door de scanner ging): één attest, met beide bladen.
    const al = b.scan?.playerId != null ? groepen.find((g) => g.scan?.playerId === b.scan!.playerId) : undefined
    if (al) al.blz.push(i)
    else groepen.push({ blz: [i], scan: b.scan })
  })
  if (groepen.length < 2) return [{ bestand, scan: groepen[0]?.scan ?? null }]
  const bron = await PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false })
  const naam = bestand.name.replace(/\.pdf$/i, '')
  const uit: { bestand: File; scan: ScanUitkomst }[] = []
  for (const g of groepen) {
    const pdf = await PDFDocument.create()
    for (const blad of await pdf.copyPages(bron, g.blz)) pdf.addPage(blad)
    uit.push({ bestand: new File([new Uint8Array(await pdf.save())], `${naam} (blad ${g.blz[0]! + 1}).pdf`, { type: 'application/pdf' }), scan: g.scan })
  }
  return uit
}
