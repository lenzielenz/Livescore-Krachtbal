// De loting van de bekercompetitie lezen van krachtbal.be/bekercompetitie.php.
//
// De pagina toont per beker (BHH, BHD, … BU12) en per ronde een rij kaartjes. Elk kaartje
// (`kb-griditem`) heeft dezelfde opbouw:
//   • kb-nhadateholder: "BHH 1/16e Finale" · "19/12/2026" · "20:00"
//   • kb-natlogoarea:   "KBC Heist (2NH)" · " - " of "30 - 0" · "t Klaverken Buggenhout (1NH)"
//   • kb-locationarea:  het terrein, en een tweede met de scheidsrechter
// We lezen per kaartje de <span>-teksten in die blokken, niet op vaste regelnummers — zo overleeft
// de lezing een extra witregel of attribuut. Puur (geen DB), dus testbaar op een opgeslagen pagina.

import { bekerDef, bekerRondeUitTekst, type BekerRonde } from './beker'

export const BEKER_URL_DEFAULT = 'https://www.krachtbal.be/bekercompetitie.php'

export interface BekerRij {
  /** BHH, BHD, … BU12 */
  bekerCode: string
  ronde: BekerRonde
  /** YYYY-MM-DD (Belgische kalenderdag) */
  datum: string
  /** HH:MM, of null als de federatie (nog) geen uur gaf */
  uur: string | null
  thuis: string
  /** Reekscode achter de naam, bv. "2NH" uit "KBC Heist (2NH)"; null bij de jeugd. */
  thuisCode: string | null
  uit: string
  uitCode: string | null
  /** Ingevulde uitslag (bv. een forfait 30–0); null = nog niet gespeeld. */
  score: { thuis: number; uit: number } | null
  terrein: string | null
  scheidsrechter: string | null
}

const ENTITEITEN: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', '#39': "'" }

function tekst(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => {
      if (ENTITEITEN[e.toLowerCase()]) return ENTITEITEN[e.toLowerCase()]
      if (e.startsWith('#x')) return String.fromCodePoint(parseInt(e.slice(2), 16))
      if (e.startsWith('#')) return String.fromCodePoint(Number(e.slice(1)))
      return m
    })
    .replace(/\s+/g, ' ')
    .trim()
}

/** De teksten van alle <span>'s binnen het eerste blok met deze klasse. */
function spansIn(html: string, klasse: string): string[] {
  const start = html.search(new RegExp(`class="[^"]*\\b${klasse}\\b`))
  if (start < 0) return []
  const rest = html.slice(start)
  // Een <ul> of <div> sluit zonder genest blok van hetzelfde soort; we nemen tot de eerste </ul>
  // of tot het volgende blok — wat eerst komt.
  const einde = rest.search(/<\/ul>|class="kb-locationarea"/)
  const blok = einde > 0 ? rest.slice(0, einde) : rest
  return [...blok.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map((m) => tekst(m[1]))
}

/** "KBC Heist (2NH)" → { naam: "KBC Heist", code: "2NH" } */
export function splitsPloeg(raw: string): { naam: string; code: string | null } {
  const m = /^(.*?)\s*\(([A-Z0-9 ]{1,8})\)\s*$/.exec(raw.trim())
  if (m) return { naam: m[1].trim(), code: m[2].replace(/\s+/g, '').toUpperCase() }
  return { naam: raw.trim(), code: null }
}

function datumIso(raw: string): string | null {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw)
  if (!m) return null
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

function uurNorm(raw: string): string | null {
  const m = /(\d{1,2})[:.hu](\d{2})/.exec(raw)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

function scoreUit(raw: string): { thuis: number; uit: number } | null {
  const m = /(\d+)\s*[-–]\s*(\d+)/.exec(raw)
  return m ? { thuis: Number(m[1]), uit: Number(m[2]) } : null
}

/** Leest alle bekerwedstrijden van de pagina. Kaartjes die niet te lezen zijn, worden overgeslagen. */
export function parseBekerHtml(html: string): BekerRij[] {
  const rijen: BekerRij[] = []
  const stukken = html.split(/class="kb-griditem"/).slice(1)
  for (const stuk of stukken) {
    const kop = spansIn(stuk, 'kb-nhadateholder')
    const logo = spansIn(stuk, 'kb-natlogoarea')
    if (kop.length < 2 || logo.length < 3) continue

    const label = kop[0] // "BHH 1/16e Finale"
    const code = /^\s*(B[A-Z0-9]+)\b/.exec(label)?.[1]?.toUpperCase()
    if (!code || !bekerDef(code)) continue
    const ronde = bekerRondeUitTekst(label.slice(code.length))
    if (!ronde) continue
    const datum = datumIso(kop[1])
    if (!datum) continue

    const thuis = splitsPloeg(logo[0])
    const uit = splitsPloeg(logo[2])
    if (!thuis.naam || !uit.naam) continue

    const locaties = [...stuk.matchAll(/class="kb-locationarea"[^>]*>([\s\S]*?)<\/div>/gi)].map((m) => ({
      ruw: m[1],
      tekst: tekst(m[1]),
    }))
    const terrein = locaties.find((l) => !/scheids/i.test(l.ruw))?.tekst || null
    const scheids = locaties.find((l) => /scheids/i.test(l.ruw))?.tekst || null

    rijen.push({
      bekerCode: code,
      ronde,
      datum,
      uur: kop[2] ? uurNorm(kop[2]) : null,
      thuis: thuis.naam,
      thuisCode: thuis.code,
      uit: uit.naam,
      uitCode: uit.code,
      score: scoreUit(logo[1]),
      terrein,
      scheidsrechter: scheids && !/nog (niet|toe te)/i.test(scheids) ? scheids : null,
    })
  }
  return rijen
}
