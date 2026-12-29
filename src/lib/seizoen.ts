// Het einde van een seizoen: wie is kampioen, wie stijgt en wie zakt. Puur — geen databank — zodat de
// regels van RVIO art. 28-29 en RCVK item 35 los te testen zijn. De federatie beslist altijd zelf: dit
// maakt het voorstel, `keuzes` van de federatie gaan voor (lib/seizoen-server.ts, /beheer/seizoen).
//
//   · kampioen = meeste punten; samen bovenaan → testwedstrijd op neutraal terrein;
//   · de kampioen stijgt, de laatste zakt; bij meer regionale reeksen stijgen alle winnaars en zakken er
//     evenveel uit de reeks erboven;
//   · nationaal hoogstens één ploeg per club in een reeks (1ste Nationale Dames en 2de Nationale Heren: twee).
//     Mag de kampioen niet, dan speelt plaats 2 tot 5 een stijgingsduel tegen de daler van de hogere reeks;
//   · beloften volgen hun eerste ploeg; jeugd heeft een kampioen, maar stijgt of zakt niet;
//   · wie weigert te stijgen, start het volgende seizoen met zes strafpunten.

import { computeStandings, type StandingRow, type StandingsMatch } from './standings'

export const STRAF_WEIGEREN = 6
/** RCVK item 46: de clubs horen het minstens vijf kalenderdagen vooraf. */
export const TEST_VOORAF_DAGEN = 5

/** De reeks erboven, per volwassen reeks. Beloften en jeugd staan er bewust niet in. */
const HOGER: Record<string, string> = { '2NAH': '1NAH', LH: '2NAH', RHA: 'LH', RHB: 'LH', RHC: 'LH', LD: '1NAD', RDA: 'LD', RDB: 'LD' }
/** Hoogstens zoveel ploegen van één club in deze reeks (RCVK item 35); niet vermeld = geen grens. */
const MAX_PER_CLUB: Record<string, number> = { '1NAH': 1, '1NAD': 2, '2NAH': 2 }
const BELOFTEN: Record<string, string> = { '1NAHB': '1NAH', '2NAHB': '2NAH' }
const BELOFTEN_VAN: Record<string, string> = { '1NAH': '1NAHB', '2NAH': '2NAHB' }
const REGIONAAL_HEREN = ['RHA', 'RHB', 'RHC']

export type SlotPloeg = { teamId: number; naam: string; clubId: number | null }
export type SlotReeks = {
  reeks: string
  stand: StandingRow[]
  /** Nog te spelen competitiewedstrijden. */
  open: number
  /** Gespeelde testwedstrijden van deze reeks. */
  testen: StandingsMatch[]
}
export type Keuzes = {
  /** Kampioen met de hand gekozen (per reeks). */
  kampioen?: Record<string, number>
  /** Nieuwe reeks met de hand gekozen (per ploeg). */
  naar?: Record<string, string>
  /** Ploegen die weigeren te stijgen. */
  weigert?: number[]
}
export type SlotRij = {
  teamId: number
  naam: string
  plaats: number
  punten: number
  naar: string
  /** Waarom deze ploeg van reeks verandert (of net niet), in enkele woorden. */
  reden: string | null
  hand: boolean
  weigert: boolean
}
export type SlotTest = { soort: 'kampioen' | 'daler' | 'stijgingsduel'; ploegen: number[] }
export type SlotVoorstel = {
  reeks: string
  open: number
  gespeeld: boolean
  kampioen: number | null
  stijgt: number[]
  daalt: number[]
  testen: SlotTest[]
  rijen: SlotRij[]
}

/**
 * Een groep met evenveel punten op volgorde zetten met hun testwedstrijden. Null = nog niet beslist:
 * niet iedereen speelde tegen iedereen, of er staan er nog altijd gelijk op de plaats die telt.
 */
export function metTest(groep: number[], testen: StandingsMatch[], plaats: number): number[] | null {
  const ids = new Set(groep)
  const ond = testen.filter((t) => ids.has(t.homeId) && ids.has(t.awayId))
  const paren = new Set(ond.map((t) => [t.homeId, t.awayId].sort((a, b) => a - b).join('-')))
  if (paren.size < (groep.length * (groep.length - 1)) / 2) return null
  const stand = computeStandings(ond, groep, { gelijk: 'nacompetitie' })
  const [a, b] = [stand[plaats - 1], stand[plaats]]
  if (a && b && a.points === b.points && a.diff === b.diff) return null
  return stand.map((r) => r.teamId)
}

/** De ploegen die samen staan rond de grens tussen plaats `na` en `na + 1` (1-gebaseerd), of leeg. */
function gelijkOp(stand: StandingRow[], na: number): number[] {
  const [a, b] = [stand[na - 1], stand[na]]
  if (!a || !b || a.points !== b.points) return []
  return stand.filter((r) => r.points === a.points).map((r) => r.teamId)
}

/** Volgorde na de testwedstrijden op één grens; `open` = de groep die nog een testwedstrijd nodig heeft. */
function beslis(volgorde: number[], stand: StandingRow[], na: number, testen: StandingsMatch[]): { volgorde: number[]; open: number[] } {
  const groep = gelijkOp(stand, na)
  if (!groep.length) return { volgorde, open: [] }
  const plaatsen = groep.map((t) => volgorde.indexOf(t))
  const eerste = Math.min(...plaatsen)
  // Een met de hand gekozen kampioen trok de groep uit elkaar: dan is er al beslist.
  if (Math.max(...plaatsen) - eerste + 1 !== groep.length) return { volgorde, open: [] }
  const geordend = metTest(groep, testen, na - eerste)
  if (!geordend) return { volgorde, open: groep }
  const uit = [...volgorde]
  geordend.forEach((t, i) => (uit[eerste + i] = t))
  return { volgorde: uit, open: [] }
}

export function seizoenSlot(reeksen: SlotReeks[], ploegen: Map<number, SlotPloeg>, keuzes: Keuzes = {}): SlotVoorstel[] {
  const met = new Map(reeksen.filter((r) => r.stand.length).map((r) => [r.reeks, r]))
  const naam = (id: number) => ploegen.get(id)?.naam ?? `ploeg ${id}`
  const club = (id: number) => ploegen.get(id)?.clubId ?? null
  const weigert = new Set(keuzes.weigert ?? [])

  const naar = new Map<number, { reeks: string; reden: string | null }>()
  const volgordes = new Map<string, number[]>()
  const testen = new Map<string, SlotTest[]>()
  const kampioen = new Map<string, number | null>()
  for (const [reeks, r] of met) {
    volgordes.set(reeks, r.stand.map((s) => s.teamId))
    testen.set(reeks, [])
    r.stand.forEach((s) => naar.set(s.teamId, { reeks, reden: null }))
  }

  // 1. De kampioen van elke reeks (ook beloften en jeugd).
  for (const [reeks, r] of met) {
    const hand = keuzes.kampioen?.[reeks]
    const v = volgordes.get(reeks)!
    if (hand != null && v.includes(hand)) {
      volgordes.set(reeks, [hand, ...v.filter((t) => t !== hand)])
      kampioen.set(reeks, hand)
      continue
    }
    if (!r.stand.some((s) => s.played)) {
      kampioen.set(reeks, null)
      continue
    }
    const b = beslis(v, r.stand, 1, r.testen)
    volgordes.set(reeks, b.volgorde)
    if (b.open.length) testen.get(reeks)!.push({ soort: 'kampioen', ploegen: b.open })
    kampioen.set(reeks, b.open.length ? null : (b.volgorde[0] ?? null))
  }

  // 2. Dalers: evenveel als er reeksen onder hangen, en minstens één zolang er een lagere reeks is.
  const lager = (reeks: string) => [...met.keys()].filter((x) => HOGER[x] === reeks)
  const kleinste = (opties: string[]) =>
    [...opties].sort((a, b) => aantalIn(a) - aantalIn(b) || a.localeCompare(b))[0]!
  const aantalIn = (reeks: string) => [...naar.values()].filter((n) => n.reeks === reeks).length
  const dalers = new Map<string, number[]>()
  for (const [reeks, r] of met) {
    const onder = lager(reeks)
    if (!onder.length || !r.stand.some((s) => s.played)) continue
    const n = Math.min(onder.length, r.stand.length - 1)
    if (n < 1) continue
    const grens = r.stand.length - n
    const b = beslis(volgordes.get(reeks)!, r.stand, grens, r.testen)
    // Staan ze ook samen bovenaan (een heel kleine reeks), dan zegt de eerste testwedstrijd genoeg.
    const al = testen.get(reeks)!.some((t) => t.ploegen.length === b.open.length)
    if (b.open.length && !al) testen.get(reeks)!.push({ soort: 'daler', ploegen: b.open })
    if (!b.open.length) volgordes.set(reeks, b.volgorde)
    const zakt = b.open.length ? volgordes.get(reeks)!.slice(grens).filter((t) => !b.open.includes(t)) : b.volgorde.slice(grens)
    dalers.set(reeks, zakt)
    for (const t of zakt) naar.set(t, { reeks: kleinste(onder), reden: r.stand.length - volgordes.get(reeks)!.indexOf(t) === 1 ? 'laatste' : 'zakt mee' })
  }

  // 3. Stijgers.
  for (const [reeks, r] of met) {
    const boven = HOGER[reeks]
    const kamp = kampioen.get(reeks) ?? null
    if (!boven || !met.has(boven) || kamp == null) continue
    const max = MAX_PER_CLUB[boven]
    const plaatsVrij = (t: number) => {
      if (!max || club(t) == null) return true
      return [...naar].filter(([id, n]) => n.reeks === boven && id !== t && club(id) === club(t)).length < max
    }
    if (weigert.has(kamp)) {
      naar.set(kamp, { reeks, reden: 'weigert te stijgen' })
      continue
    }
    if (plaatsVrij(kamp)) {
      naar.set(kamp, { reeks: boven, reden: 'kampioen' })
      continue
    }
    // De club zit al vol in de hogere reeks: plaats 2 tot 5 speelt een stijgingsduel tegen de daler.
    naar.set(kamp, { reeks, reden: 'club zit al in de reeks erboven' })
    const uitdager = volgordes.get(reeks)!.slice(1, 5).find((t) => plaatsVrij(t) && !weigert.has(t))
    const daler = dalers.get(boven)?.at(-1)
    if (uitdager == null || daler == null) continue
    const duel = metTest([uitdager, daler], r.testen, 1)
    if (!duel) testen.get(reeks)!.push({ soort: 'stijgingsduel', ploegen: [uitdager, daler] })
    else if (duel[0] === uitdager) naar.set(uitdager, { reeks: boven, reden: 'won het stijgingsduel' })
    else naar.set(daler, { reeks: boven, reden: 'won het stijgingsduel' })
  }

  // 4. Beloften volgen de eerste ploeg van hun club.
  for (const [reeks, eerste] of Object.entries(BELOFTEN)) {
    const r = met.get(reeks)
    if (!r || !met.has(eerste)) continue
    for (const s of r.stand) {
      const fanion = met.get(eerste)!.stand.find((x) => club(x.teamId) != null && club(x.teamId) === club(s.teamId))
      const nieuw = fanion ? naar.get(fanion.teamId)?.reeks : undefined
      if (!nieuw || nieuw === eerste) continue
      const doel = BELOFTEN_VAN[nieuw] ?? kleinste(REGIONAAL_HEREN.filter((x) => met.has(x)).length ? REGIONAAL_HEREN.filter((x) => met.has(x)) : ['RHA'])
      naar.set(s.teamId, { reeks: doel, reden: 'volgt de eerste ploeg' })
    }
  }

  // 5. De keuzes van de federatie gaan voor.
  for (const [id, reeks] of Object.entries(keuzes.naar ?? {})) if (naar.has(Number(id))) naar.set(Number(id), { reeks, reden: 'gekozen' })

  return reeksen
    .filter((r) => met.has(r.reeks))
    .map((r) => {
      const volgorde = volgordes.get(r.reeks)!
      const rijen = volgorde.map((t, i): SlotRij => {
        const n = naar.get(t)!
        return {
          teamId: t,
          naam: naam(t),
          plaats: i + 1,
          punten: r.stand.find((s) => s.teamId === t)!.points,
          naar: n.reeks,
          reden: n.reden,
          hand: keuzes.naar?.[String(t)] != null,
          weigert: weigert.has(t),
        }
      })
      const weg = (hoger: boolean) => rijen.filter((x) => x.naar !== r.reeks && isHoger(x.naar, r.reeks) === hoger).map((x) => x.teamId)
      return { reeks: r.reeks, open: r.open, gespeeld: r.stand.some((s) => s.played > 0), kampioen: kampioen.get(r.reeks) ?? null, stijgt: weg(true), daalt: weg(false), testen: testen.get(r.reeks)!, rijen }
    })
}

const NIVEAU: Record<string, number> = { '1NAH': 1, '1NAHB': 1, '1NAD': 1, '2NAH': 2, '2NAHB': 2, LH: 3, LD: 3, RHA: 4, RHB: 4, RHC: 4, RDA: 4, RDB: 4 }
/** Ligt reeks `a` hoger dan reeks `b`? */
export const isHoger = (a: string, b: string): boolean => (NIVEAU[a] ?? 9) < (NIVEAU[b] ?? 9)

/** Naar welke reeksen kan een ploeg uit deze reeks verhuizen (heren bij heren, dames bij dames)? */
export function mogelijkeReeksen(reeks: string): string[] {
  if (NIVEAU[reeks] == null) return [reeks]
  if (BELOFTEN[reeks]) return [...Object.keys(BELOFTEN), ...REGIONAAL_HEREN]
  const dames = /^(1NAD|LD|RD)/.test(reeks)
  return Object.keys(NIVEAU).filter((r) => !BELOFTEN[r] && /^(1NAD|LD|RD)/.test(r) === dames)
}

/** Wat staat er nog in de weg om de eindstand vast te leggen? Leeg = klaar. */
export function slotBezwaren(v: SlotVoorstel[]): { open: number; testen: number } {
  return { open: v.reduce((n, r) => n + r.open, 0), testen: v.reduce((n, r) => n + r.testen.length, 0) }
}
