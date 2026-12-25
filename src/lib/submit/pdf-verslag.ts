import { PDFDocument, type PDFFont, rgb, StandardFonts } from 'pdf-lib'

import { formatDateBE, formatTimeBE } from '../datetime'
import type { Aanwezig, Punt } from '../vergadering'

// Het verslag van een vergadering (lib/vergaderingen-server.ts) als A4. WinAnsi-fonts: enkel Latijnse tekens
// (zie CLAUDE.md); wat de font niet kent, valt weg in plaats van de PDF te laten mislukken.

export type VerslagPdf = { wie: string; titel: string; datum: string; plaats: string; aanwezig: Aanwezig[]; punten: Punt[]; klaar: boolean }

const veilig = (t: string) =>
  String(t ?? '')
    .replace(/[–—−]/g, '-')
    .replace(/[‘’′]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[\u00a0\t]/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF€•]/g, '')

/** Lichte opmaak naar platte regels: koppen, opsommingen en vet; links als gewone tekst. */
function regels(t: string): { t: string; punt: boolean; vet: boolean }[] {
  return t.split('\n').map((r) => {
    const kop = /^\s*#{1,6}\s+/.exec(r)
    const punt = /^\s*(?:[-*]|\d+\.)\s+/.exec(r)
    const kaal = r.slice((kop ?? punt)?.[0].length ?? 0)
    const nr = punt && /\d+\./.exec(punt[0])
    return { t: (nr ? `${nr[0]} ` : '') + kaal.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)'), punt: Boolean(punt) && !nr, vet: Boolean(kop) }
  })
}

export async function generateVerslagPdf(d: VerslagPdf): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.setTitle(veilig(`Verslag ${d.wie}`))
  pdf.setLanguage('nl-BE')
  const r = await pdf.embedFont(StandardFonts.Helvetica)
  const v = await pdf.embedFont(StandardFonts.HelveticaBold)
  const [B, H, M] = [595.28, 841.89, 56]
  const BLAUW = rgb(0.12, 0.36, 0.72)
  const GRIJS = rgb(0.38, 0.41, 0.46)
  const ZWART = rgb(0.08, 0.09, 0.11)
  let p = pdf.addPage([B, H])
  let y = H - M
  const ruimte = (h: number) => {
    if (y - h < M + 14) {
      p = pdf.addPage([B, H])
      y = H - M
    }
  }
  const breek = (t: string, f: PDFFont, m: number, max: number): string[] => {
    const uit: string[] = []
    let nu = ''
    for (let w of veilig(t).split(/ +/)) {
      // Een woord dat nooit past (een lang webadres): in stukken.
      while (f.widthOfTextAtSize(w, m) > max) {
        let n = w.length
        while (n > 1 && f.widthOfTextAtSize(w.slice(0, n), m) > max) n--
        if (nu) uit.push(nu)
        nu = ''
        uit.push(w.slice(0, n))
        w = w.slice(n)
      }
      const met = nu ? `${nu} ${w}` : w
      if (nu && f.widthOfTextAtSize(met, m) > max) {
        uit.push(nu)
        nu = w
      } else nu = met
    }
    return nu ? [...uit, nu] : uit
  }
  const schrijf = (t: string, o: { f?: PDFFont; m?: number; x?: number; kleur?: ReturnType<typeof rgb>; bol?: boolean; lijn?: number } = {}) => {
    const { f = r, m = 11, x = 0, kleur = ZWART, bol, lijn = 1.42 } = o
    breek(t, f, m, B - 2 * M - x).forEach((l, i) => {
      ruimte(m * lijn)
      y -= m * lijn
      if (bol && i === 0) p.drawCircle({ x: M + x - 9, y: y + m * 0.33, size: 1.9, color: BLAUW })
      p.drawText(l, { x: M + x, y, size: m, font: f, color: kleur })
    })
  }

  schrijf(d.wie, { f: v, m: 11, kleur: BLAUW })
  schrijf(d.titel === 'Verslag' ? 'Verslag van de vergadering' : d.titel, { f: v, m: 21 })
  y -= 5
  schrijf([formatDateBE(d.datum, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), formatTimeBE(d.datum), d.plaats].filter(Boolean).join('  •  '), { kleur: GRIJS })
  if (!d.klaar) schrijf('Ontwerp: dit verslag is nog niet klaar.', { f: v, kleur: rgb(0.75, 0.35, 0.05) })
  y -= 10
  for (const [s, label] of [['ja', 'Aanwezig'], ['verontschuldigd', 'Verontschuldigd'], ['nee', 'Afwezig']] as const) {
    const namen = d.aanwezig.filter((a) => a.s === s).map((a) => a.n)
    if (!namen.length) continue
    ruimte(30)
    schrijf(label, { f: v, m: 9.5, kleur: GRIJS })
    schrijf(namen.join(', '))
    y -= 4
  }
  y -= 4
  d.punten.forEach((punt, i) => {
    ruimte(64)
    y -= 12
    p.drawLine({ start: { x: M, y }, end: { x: B - M, y }, thickness: 0.7, color: rgb(0.84, 0.86, 0.89) })
    y -= 5
    schrijf(`${i + 1}. ${punt.t}`, { f: v, m: 13.5 })
    y -= 3
    for (const l of punt.v ? regels(punt.v) : []) {
      if (l.t.trim()) schrijf(l.t, { x: l.punt ? 14 : 0, bol: l.punt, f: l.vet ? v : r })
      else y -= 6
    }
    if (punt.b) {
      y -= 5
      schrijf('Beslissing', { f: v, m: 9.5, kleur: BLAUW })
      for (const l of regels(punt.b)) if (l.t.trim()) schrijf(l.t, { f: v, x: l.punt ? 14 : 0, bol: l.punt })
    }
    if (punt.acties.length) {
      y -= 5
      schrijf('Taken', { f: v, m: 9.5, kleur: BLAUW })
      for (const a of punt.acties) {
        const extra = [a.wie, a.tegen && `tegen ${formatDateBE(`${a.tegen}T12:00:00Z`, { day: 'numeric', month: 'long' })}`].filter(Boolean).join(', ')
        schrijf(extra ? `${a.t} (${extra})` : a.t, { x: 14, bol: true })
      }
    }
  })
  const n = pdf.getPageCount()
  pdf.getPages().forEach((b, i) => {
    const t = veilig(`${d.wie}  •  ${formatDateBE(d.datum)}  •  ${i + 1}/${n}`)
    b.drawText(t, { x: (B - r.widthOfTextAtSize(t, 8.5)) / 2, y: 30, size: 8.5, font: r, color: GRIJS })
  })
  return pdf.save()
}
