// De tijdreis door de erelijst: één jaar tegelijk, met wat er toen gewonnen werd en hoe de stand er dan voor stond.
// Puur, los van React en databank.

import { canoniekeClubNaam, isPlaceholder, seizoenNaarJaar, type BekerwinnaarsSeizoenInput, type KampioenenSeizoenInput, type ReferendumPrijsInput } from './erelijst'

export type Soort = 'titel' | 'beker' | 'speler'
/** Eén prijs. `wat` = de reeks, de beker of de prijs; `wie` = enkel bij een speler. */
export type Prijs = { soort: Soort; wat: string; club: string; wie?: string }
export type Blad = { jaar: number; seizoen: string; prijzen: Prijs[]; stil?: string }

const VOLGORDE: Record<Soort, number> = { titel: 0, beker: 1, speler: 2 }

/** Alle jaren van het eerste tot het laatste, ook die zonder prijzen. `club` beperkt het tot één club. */
export function bladen(kampioenen: KampioenenSeizoenInput[], bekers: BekerwinnaarsSeizoenInput[], spelers: ReferendumPrijsInput[], club?: string): Blad[] {
  const m = new Map<number, Blad>()
  const blad = (jaar: number): Blad => {
    let b = m.get(jaar)
    if (!b) m.set(jaar, (b = { jaar, seizoen: `${jaar - 1}-${jaar}`, prijzen: [] }))
    return b
  }
  const zet = (jaar: number, p: Prijs) => {
    if (jaar && !isPlaceholder(p.club) && (!club || canoniekeClubNaam(p.club) === club)) blad(jaar).prijzen.push(p)
  }
  for (const s of kampioenen) {
    const jaar = seizoenNaarJaar(s.seizoen)
    for (const r of s.reeksen ?? []) {
      if (/stopgezet|geannuleerd|covid/i.test(r.reeksNaam) && isPlaceholder(r.kampioen)) blad(jaar).stil = 'Geen competitie door corona'
      else zet(jaar, { soort: 'titel', wat: r.reeksNaam, club: r.kampioen })
    }
  }
  for (const s of bekers) for (const w of s.winnaars ?? []) zet(seizoenNaarJaar(s.seizoen), { soort: 'beker', wat: w.categorie, club: w.ploeg })
  for (const p of spelers) for (const w of p.winnaars ?? []) if (!isPlaceholder(w.naam)) zet(Number(w.jaar) || 0, { soort: 'speler', wat: p.prijs, club: w.club, wie: w.naam })
  // Een club begint bij haar eerste prijs; een stil jaar telt enkel tussen haar eerste en haar laatste.
  const jaren = [...m.values()].filter((b) => b.prijzen.length || (!club && b.stil)).map((b) => b.jaar)
  if (!jaren.length) return []
  const uit: Blad[] = []
  for (let j = Math.min(...jaren); j <= Math.max(...jaren); j++) uit.push(m.get(j) ?? { jaar: j, seizoen: `${j - 1}-${j}`, prijzen: [] })
  for (const b of uit) b.prijzen.sort((x, y) => VOLGORDE[x.soort] - VOLGORDE[y.soort])
  return uit
}

export type Stand = { titel: number; beker: number; speler: number }
/** Hoeveel prijzen er bij elk jaar al op de teller stonden. */
export function lopendeStand(b: Blad[]): Stand[] {
  const s: Stand = { titel: 0, beker: 0, speler: 0 }
  return b.map((x) => {
    for (const p of x.prijzen) s[p.soort]++
    return { ...s }
  })
}

export type Plaats = { club: string; aantal: number; erbij: number }
/** De eerste vijf clubs aller tijden, zoals het er in elk jaar voor stond. `erbij` = dat jaar zelf gewonnen. */
export function race(b: Blad[], hoeveel = 5): Plaats[][] {
  const totaal = new Map<string, number>()
  return b.map((x) => {
    const erbij = new Map<string, number>()
    for (const p of x.prijzen) {
      const c = canoniekeClubNaam(p.club.trim())
      totaal.set(c, (totaal.get(c) ?? 0) + 1)
      erbij.set(c, (erbij.get(c) ?? 0) + 1)
    }
    return [...totaal].sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0])).slice(0, hoeveel).map(([club, aantal]) => ({ club, aantal, erbij: erbij.get(club) ?? 0 }))
  })
}

export type Halte = { jaar: number; tekst: string }
const rang = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? 'ste' : 'de'}`

/** De jaren waar iedereen naartoe wil: het begin, het topjaar, de langste reeks en de ronde getallen. */
export function haltes(b: Blad[], club: boolean): Halte[] {
  if (b.length < 2) return []
  const uit = new Map<number, string>()
  const zet = (jaar: number | undefined, tekst: string) => {
    if (jaar && !uit.has(jaar)) uit.set(jaar, tekst)
  }
  const eerste = (soort: Soort) => b.find((x) => x.prijzen.some((p) => p.soort === soort))?.jaar
  const laatste = b[b.length - 1].jaar
  if (club) {
    const top = b.reduce((m, x) => (x.prijzen.length >= m.prijzen.length ? x : m))
    if (top.prijzen.length > 1) zet(top.jaar, `Topjaar: ${top.prijzen.length} prijzen`)
    let lengte = 0
    let beste = { lengte: 0, jaar: 0 }
    for (const x of b) {
      if (x.stil) continue
      lengte = x.prijzen.some((p) => p.soort === 'titel') ? lengte + 1 : 0
      if (lengte > beste.lengte) beste = { lengte, jaar: x.jaar }
    }
    if (beste.lengte >= 3) zet(beste.jaar, `${beste.lengte} jaar op rij kampioen`)
    const stand = lopendeStand(b)
    for (const n of [100, 50, 25, 10]) {
      const i = stand.findIndex((s) => s.titel >= n)
      if (i >= 0) zet(b[i].jaar, `${rang(n)} titel`)
    }
  }
  zet(eerste('titel'), club ? 'Eerste titel' : 'Waar het begon')
  zet(eerste('beker'), 'Eerste beker')
  zet(eerste('speler'), 'Eerste speler van het jaar')
  if (!club) for (const n of [50, 25, 10]) if (b.some((x) => x.jaar === laatste - n)) zet(laatste - n, `${n} jaar geleden`)
  return [...uit].map(([jaar, tekst]) => ({ jaar, tekst })).sort((x, y) => x.jaar - y.jaar)
}
