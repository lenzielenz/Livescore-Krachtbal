import { FEDERATIE_URL_DEFAULT, haalFederatiePagina } from './federatie-fetch'
import { kalenderDatums, kalenderWeken, parseUitgesteld, parseUitslagen, type UitgesteldeWedstrijd } from './federatie-uitslagen'
import { parseResultsHtml, type RawResult } from './results-import'

// De volledige seizoenskalender van de federatie ophalen, week per week.
//
// kalender.php toont standaard enkel de huidige speelweek. Wie alleen die leest, mist alles wat de
// federatie achteraf nog verandert: een forfait dat na een gespeelde wedstrijd wordt uitgesproken,
// een verbeterde score, een wedstrijd die uitgesteld wordt. Zo liepen onze rangschikkingen uit de
// pas met die van de federatie. Een andere week kies je met filter_kalender.php?kal_datum=N: dat
// zet de keuze in de PHP-sessie en stuurt door naar kalender.php. Daarom één sessiecookie, en de
// weken na elkaar (niet tegelijk: ze delen die ene sessie).

export interface SeizoenKalender {
  rijen: RawResult[]
  uitgesteld: UitgesteldeWedstrijd[]
  weken: number
  fouten: string[]
}

const basisVan = (url: string) => url.replace(/[^/]*$/, '')

export async function haalSeizoenKalender(
  opties: { url?: string; tot?: Date; maxWeken?: number } = {},
): Promise<SeizoenKalender> {
  const url = (opties.url ?? FEDERATIE_URL_DEFAULT).trim()
  const basis = basisVan(url)
  const tot = (opties.tot ?? new Date()).toISOString().slice(0, 10)
  const uit: SeizoenKalender = { rijen: [], uitgesteld: [], weken: 0, fouten: [] }

  const start = await haalFederatiePagina(url)
  if (start.status >= 400) throw new Error(`Federatiesite antwoordde ${start.status}.`)
  let cookie = start.cookie
  const pagina = (html: string) => {
    uit.rijen.push(...parseUitslagen(html, parseResultsHtml))
    uit.uitgesteld.push(...parseUitgesteld(html))
  }
  pagina(start.html)

  const weken = kalenderWeken(start.html).slice(0, opties.maxWeken ?? 60)
  for (const nr of weken) {
    try {
      const filter = await haalFederatiePagina(`${basis}filter_kalender.php?kal_datum=${nr}`, 20_000, { cookie, volgDoor: false })
      cookie = filter.cookie ?? cookie
      const week = await haalFederatiePagina(url, 20_000, { cookie })
      const datums = kalenderDatums(week.html)
      // Voorbij vandaag: verdere weken hebben nog geen uitslagen.
      if (datums.length && datums.every((d) => d > tot)) break
      pagina(week.html)
      uit.weken++
    } catch (e) {
      uit.fouten.push(`week ${nr}: ${(e as Error).message}`)
    }
  }
  // Dezelfde wedstrijd kan op twee pagina's staan (de standaardpagina is ook een week).
  const gezien = new Set<string>()
  uit.rijen = uit.rijen.filter((r) => {
    const k = `${r.reeks}|${r.date}|${r.home.toLowerCase()}|${r.away.toLowerCase()}`
    return gezien.has(k) ? false : (gezien.add(k), true)
  })
  const gezienU = new Set<string>()
  uit.uitgesteld = uit.uitgesteld.filter((r) => {
    const k = `${r.reeks}|${r.date}|${r.home.toLowerCase()}|${r.away.toLowerCase()}`
    return gezienU.has(k) ? false : (gezienU.add(k), true)
  })
  return uit
}
