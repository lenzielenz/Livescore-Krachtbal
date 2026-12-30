import { PAGINA, QR, QR_MARGE, QR_ONDER, QR_OUD, type Rect } from './medische-kaart-layout'
import { afbeelden, homografieBest, type Punt } from './medische-kaart-lezen'

// Wat de camera ziet terwijl iemand een attest fotografeert, in mensentaal. Puur, en veilig voor de browser (het
// ondertekenen en nakijken van de code zelf gebeurt op de server, lib/medische-kaart-code.ts).
//
// Uit de QR-codes in beeld rekenen we waar de vier hoeken van het blad liggen. Staan die alle vier in de foto en is het
// blad groot genoeg, dan is het goed — hoe het blad ook gedraaid ligt: de lezer draait het zelf recht.

export type Code = { tekst: string; linksboven: Punt; rechtsboven: Punt; linksonder: Punt; rechtsonder: Punt }
export type Zicht = { toon: 'zoek' | 'goed' | 'fout'; tekst: string }

/** Wat staat er in deze code? Null: geen code van een medisch attest. */
export function codeInhoud(tekst: string): { persoonlijk: string | null; vak: Rect } | null {
  const t = tekst.trim()
  const persoonlijk = /\/k\/(K[0-9A-Z]+-[0-9A-Z]{8})(?:$|[/?#])/i.exec(t)?.[1]?.toUpperCase() ?? null
  if (!persoonlijk && !/\/(?:attest|b\/\d{1,9})(?:$|[/?#])/i.test(t)) return null
  const nieuw = /^HTTPS?:\/\/\S+\/[KB]\//.test(t)
  return { persoonlijk, vak: !nieuw ? QR_OUD : /\/2$/.test(t) ? QR_ONDER : QR }
}

const MODULES = 33
const ZOEK: Zicht = { toon: 'zoek', tekst: 'Leg het blad plat en richt op het hele blad' }

/** `b` en `h`: de maten van het camerabeeld. `code`: het lid waarvoor iemand oplaadt (de link die hij opende). */
export function zichtUit(codes: Code[], b: number, h: number, code?: string, naam?: string): Zicht {
  if (!codes.length) return ZOEK
  const van = codes.flatMap((c) => {
    const i = codeInhoud(c.tekst)
    return i ? [{ ...c, ...i }] : []
  })
  if (!van.length) return { toon: 'fout', tekst: 'Dit is geen medisch attest' }
  const leden = new Set(van.flatMap((c) => (c.persoonlijk ? [c.persoonlijk] : [])))
  if (leden.size > 1) return { toon: 'fout', tekst: 'Eén blad per foto' }
  const lid = [...leden][0] ?? null
  if (code && lid && lid !== code.toUpperCase()) return { toon: 'fout', tekst: 'Dit is het attest van iemand anders' }

  const mm: Punt[] = []
  const px: Punt[] = []
  for (const c of van) {
    const m = (c.vak.b / (MODULES + 2 * QR_MARGE)) * QR_MARGE
    mm.push({ x: c.vak.x + m, y: c.vak.y + m }, { x: c.vak.x + c.vak.b - m, y: c.vak.y + m }, { x: c.vak.x + m, y: c.vak.y + c.vak.h - m }, { x: c.vak.x + c.vak.b - m, y: c.vak.y + c.vak.h - m })
    px.push(c.linksboven, c.rechtsboven, c.linksonder, c.rechtsonder)
  }
  const H = homografieBest(mm, px)
  if (!H) return ZOEK
  const hoek = [
    { x: 0, y: 0 },
    { x: PAGINA.b, y: 0 },
    { x: 0, y: PAGINA.h },
    { x: PAGINA.b, y: PAGINA.h },
  ].map((p) => afbeelden(H, p))
  // Eén code voorspelt de verste hoek op een paar procent na: wat speling. Met twee ligt het blad vast.
  const speling = (van.length > 1 ? 0.015 : 0.05) * Math.max(b, h)
  const lang = Math.hypot(hoek[2]!.x - hoek[0]!.x, hoek[2]!.y - hoek[0]!.y)
  if (hoek.some((p) => p.x < -speling || p.y < -speling || p.x > b + speling || p.y > h + speling)) return { toon: 'zoek', tekst: 'Iets verder: het hele blad in beeld' }
  if (lang < 0.55 * Math.max(b, h)) return { toon: 'zoek', tekst: 'Iets dichter' }
  return { toon: 'goed', tekst: lid ? `${naam ?? 'QR-code'} herkend, houd stil` : 'Blanco attest herkend, houd stil' }
}

/** Hoe scherp is dit stuk beeld (grijswaarden)? Hoe hoger, hoe scherper: het verschil van elke pixel met zijn buren. */
export function scherpte(g: Uint8ClampedArray | Uint8Array, b: number, h: number): number {
  let som = 0
  let kwadraat = 0
  let n = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < b - 1; x++) {
      const i = y * b + x
      const l = 4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - b]! - g[i + b]!
      som += l
      kwadraat += l * l
      n++
    }
  }
  return n ? kwadraat / n - (som / n) ** 2 : 0
}
