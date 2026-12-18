// De bekerboom lezen uit de PDF's die de federatie bij elke beker hangt ("Boom" op
// krachtbal.be/bekercompetitie.php, bv. Beker%20Heren%20Hoger.pdf).
//
// Alle bomen zijn hetzelfde Excel-sjabloon: 16 vakken in de 1/16e finale, dan 8, 4, 2 en de finale.
// Een ploeg die pas later instapt, staat alleen in haar 1/16-vak met een "v" (vrij = bye). Elk vak
// heeft een kopregel ("1/16-finale   1001") en daaronder drie regels:
//   +6  datum · terrein · uur
//   +12 thuisploeg (rechts: "+3" voorgift, "v" vrij of een score)
//   +18 uitploeg   (idem)
// De vaknummers zelf zijn onbetrouwbaar (in sommige PDF's staat "1E+05"), dus we lezen de vakken op
// hun POSITIE: kolom = ronde, volgorde van boven naar onder = plaats in de ronde. Dat is precies hoe
// de boom getekend is, dus vak k van ronde r+1 = winnaars van vakken 2k-1 en 2k van ronde r.
//
// Invoer is de uitvoer van `pdftotext -bbox <pdf>` (poppler): één <word> per woord met zijn
// coördinaten. Puur, zonder bestanden of netwerk, zodat het testbaar is.

import { splitsPloeg } from './beker-import'

export interface BoomPloeg {
  /** Zoals de federatie hem schrijft, zonder reekscode: "KBC Heist", "D&W Koekelare A". */
  naam: string
  /** Reekscode tussen haakjes, bv. "2NH", "U12" — null als ze ontbreekt. */
  code: string | null
  /** Voorgift in punten ("+3" achter de ploeg). */
  voorgift: number
}

export interface BoomVak {
  /** 1-gebaseerde plaats binnen de ronde, van boven naar onder. */
  plaats: number
  thuis: BoomPloeg | null
  uit: BoomPloeg | null
  /** "Vrij": maar één ploeg, die schuift zonder spelen door. */
  vrij: boolean
  datum: string | null
  uur: string | null
  /** Neutraal terrein dat de federatie al vastlegde (halve finales, finale). */
  terrein: string | null
}

export interface BoomRonde {
  /** "1/16", "1/8", "1/4", "1/2", "finale" — zelfde waarden als BEKER_RONDES. */
  ronde: string
  vakken: BoomVak[]
}

export interface BoomDef {
  titel: string
  rondes: BoomRonde[]
}

type Woord = { x0: number; y0: number; x1: number; y1: number; t: string }

const RONDE_UIT_KOP: Record<string, string> = {
  '1/16-finale': '1/16',
  '1/8-finale': '1/8',
  '1/4-finale': '1/4',
  '1/2-finale': '1/2',
  Finale: 'finale',
}
const RONDE_VOLGORDE = ['1/16', '1/8', '1/4', '1/2', 'finale']

function ontsnap(t: string): string {
  return t
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
}

function woorden(bbox: string): Woord[] {
  return [...bbox.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => ({
    x0: Number(m[1]),
    y0: Number(m[2]),
    x1: Number(m[3]),
    y1: Number(m[4]),
    t: ontsnap(m[5]),
  }))
}

/** Woorden met (bijna) dezelfde y, van links naar rechts, samen tot regels. */
function regels(ws: Woord[]): Woord[][] {
  const out: Woord[][] = []
  for (const w of [...ws].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const r = out.find((l) => Math.abs(l[0].y0 - w.y0) < 1.5)
    if (r) r.push(w)
    else out.push([w])
  }
  for (const r of out) r.sort((a, b) => a.x0 - b.x0)
  return out
}

const isDatum = (t: string) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t)
const isUur = (t: string) => /^\d{1,2}:\d{2}(:\d{2})?$/.test(t)
const isMarker = (t: string) => t === 'v' || /^\+\d+$/.test(t) || /^\d{1,3}$/.test(t)

function datumIso(t: string): string {
  const [d, m, y] = t.split('/')
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
}

/** Eén ploegregel: tekst links, eventueel een marker ("+3", "v", score) helemaal rechts. */
function leesPloeg(regel: Woord[]): { ploeg: BoomPloeg | null; vrij: boolean } {
  const ws = [...regel]
  let voorgift = 0
  let vrij = false
  while (ws.length > 1 && isMarker(ws[ws.length - 1].t)) {
    const m = ws.pop()!.t
    if (m === 'v') vrij = true
    else if (m.startsWith('+')) voorgift = Number(m.slice(1))
    // Een losse score negeren we: de uitslag komt van de wedstrijd zelf, niet van de boom.
  }
  const tekst = ws.map((w) => w.t).join(' ').trim()
  if (!tekst || isMarker(tekst)) return { ploeg: null, vrij }
  const { naam, code } = splitsPloeg(tekst)
  return { ploeg: { naam, code, voorgift }, vrij }
}

export function parseBoomBbox(bbox: string): BoomDef {
  const ws = woorden(bbox)
  const koppen = ws.filter((w) => RONDE_UIT_KOP[w.t])
  // Kolommen: de x van de koppen per ronde. Een vak loopt van zijn kop tot net vóór de volgende
  // kolom (de finale, helemaal rechts, krijgt dezelfde ruime breedte).
  const kolomX = [...new Set(koppen.map((k) => Math.round(k.x0)))].sort((a, b) => a - b)
  const breedte = (x: number) => {
    const volgende = kolomX.find((k) => k > x + 5)
    return volgende ? Math.min(volgende - x - 4, 115) : 115
  }

  // De titel staat bovenaan; vlak boven het eerste vak staat soms nog een verborgen ploeglabel uit
  // het Excel-sjabloon, dat houden we eruit.
  const eersteKop = Math.min(...koppen.map((k) => k.y0))
  const titelRegels = regels(ws.filter((w) => w.y0 < eersteKop - 12))
  const titel = titelRegels.map((r) => r.map((w) => w.t).join(' ')).join(' · ')

  const perRonde = new Map<string, BoomVak[]>()
  for (const ronde of RONDE_VOLGORDE) {
    const kops = koppen.filter((k) => RONDE_UIT_KOP[k.t] === ronde).sort((a, b) => a.y0 - b.y0)
    const vakken: BoomVak[] = kops.map((k, i) => {
      const x0 = k.x0 - 2
      const x1 = k.x0 + breedte(k.x0)
      // Inhoud: alles in de kolom tussen kop en kop + 21 pt (drie regels van ~6 pt).
      const inhoud = ws.filter((w) => w.x0 >= x0 && w.x0 < x1 && w.y0 > k.y0 + 2 && w.y0 < k.y0 + 21)
      const rs = regels(inhoud)
      const rij = (off: number) => rs.find((r) => Math.abs(r[0].y0 - (k.y0 + off)) < 2.5) ?? []
      const r1 = rij(6)
      const datum = r1.find((w) => isDatum(w.t))
      const uur = r1.find((w) => isUur(w.t))
      const terrein = r1
        .filter((w) => !isDatum(w.t) && !isUur(w.t))
        .map((w) => w.t)
        .join(' ')
        .trim()
      const h = leesPloeg(rij(12))
      const a = leesPloeg(rij(18))
      const thuis = h.ploeg
      const uit = a.ploeg
      return {
        plaats: i + 1,
        thuis,
        uit,
        vrij: (h.vrij || a.vrij) && !(thuis && uit),
        datum: datum ? datumIso(datum.t) : null,
        uur: uur ? uur.t.padStart(5, '0').slice(0, 5) : null,
        terrein: terrein || null,
      }
    })
    if (vakken.length) perRonde.set(ronde, vakken)
  }

  return { titel, rondes: RONDE_VOLGORDE.filter((r) => perRonde.has(r)).map((ronde) => ({ ronde, vakken: perRonde.get(ronde)! })) }
}
