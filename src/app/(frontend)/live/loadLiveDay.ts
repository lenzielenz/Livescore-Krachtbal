import { brusselsDayBoundsUtc, brusselsNoonUtc, brusselsParts, dateStrBE, formatTimeBE, shiftDateStr } from '@/lib/datetime'
import { purgeExpiredDemos } from '@/lib/demo'
import { buildScoreboards, type ScoreboardData } from '@/lib/match-engine'
import { createKortGeheugen } from '@/lib/kort-geheugen'
import { getPayloadClient } from '@/lib/payload-client'
import { bekerLabel, isBekerMatch } from '@/lib/beker'
import { reeksNaam } from '@/lib/reeksen'
import { MATCH_ASSUMED_DONE_MS } from '@/lib/simple-score'
import type { Speeldag } from '@/lib/speeldagen'
import { pastBijZoekterm } from '@/lib/team-search'

import type { DayMatch } from './LiveBoard'

// Leesbare reeksnaam zonder code-prefix (bv. "1ste Nationale Dames" i.p.v. "1NAD — …").
const reeksLabel = (v: unknown) => reeksNaam(v)

// Wat iedereen op het bord te zien krijgt, wordt kort onthouden (zie lib/kort-geheugen.ts). De stand zelf loopt
// daardoor niet achter: zodra het bord openstaat, komt ze binnen via /api/live/stream (day-channel.ts).
// Op globalThis, want / en /live zijn aparte bundels en zouden anders elk hun eigen geheugen hebben.
type BordGeheugen = {
  dagen: ReturnType<typeof createKortGeheugen<DayMatch[]>>
  speeldagen: ReturnType<typeof createKortGeheugen<Speeldag[]>>
  zoeklijst: ReturnType<typeof createKortGeheugen<ZoekRij[]>>
}
type ZoekRij = { id: number; velden: string[] }
const g = globalThis as typeof globalThis & { __bordGeheugen?: BordGeheugen }
const geheugen = (g.__bordGeheugen ??= {
  dagen: createKortGeheugen<DayMatch[]>({ ttlMs: 15_000, max: 12 }),
  // Leeg = wellicht een databankfout (de lading vangt die op): niet bewaren.
  speeldagen: createKortGeheugen<Speeldag[]>({ ttlMs: 60_000, max: 1, bewaar: (d) => d.length > 0 }),
  zoeklijst: createKortGeheugen<ZoekRij[]>({ ttlMs: 60_000, max: 1, bewaar: (r) => r.length > 0 }),
})

// Dag-grenzen in Belgische tijd (de server draait in UTC) zodat avondwedstrijden op de juiste dag
// vallen.
const dayBounds = (dateStr: string) => brusselsDayBoundsUtc(dateStr)

/**
 * Welke dag moet een bezoeker zonder expliciete `?date=` te zien krijgen? Vandaag als daar al iets
 * gepland/bezig is — anders de eerstvolgende dag mét een wedstrijd (bv. in augustus, vóór de
 * seizoensstart in september), zodat het bord nooit blanco opent en een bezoeker altijd meteen de
 * eerstvolgende wedstrijden ziet i.p.v. zelf te moeten doorklikken. Niets gepland in de toekomst?
 * Dan blijft "vandaag" de terugval (bestaande lege-staat met een link naar de volgende dag).
 */
export async function resolveDefaultDay(today: string): Promise<string> {
  const payload = await getPayloadClient()
  const { start: todayStart, end: todayEnd } = dayBounds(today)
  // "Vandaag" telt als geldig zodra er vandaag zelf iets staat (binnen de daggrenzen), of als er
  // een wedstrijd LIVE is (ongeacht de datum erop — een match die gisterenavond begon kan nog
  // steeds bezig zijn), zelfde logica als loadLiveDay(). Let op: NIET "datum >= vandaag" alleen —
  // dat is altijd waar zodra er ooit nog een toekomstige wedstrijd bestaat.
  const heeftVandaag = await payload
    .count({
      collection: 'matches',
      where: {
        and: [
          {
            or: [
              { and: [{ date: { greater_than_equal: todayStart } }, { date: { less_than: todayEnd } }] },
              { status: { equals: 'live' } },
            ],
          },
          { analyseOnly: { not_equals: true } },
          { isDemo: { not_equals: true } },
        ],
      },
      overrideAccess: true,
    })
    .catch(() => ({ totalDocs: 0 }))
  if (heeftVandaag.totalDocs > 0) return today

  const eerstvolgende = await payload
    .find({
      collection: 'matches',
      // Zoek strikt vanaf het begin van vandaag. Zonder deze grens gaf de oplopende sortering
      // altijd de oudste wedstrijd van het seizoen terug, waardoor maandag het voorbije weekend
      // opnieuw op de homepage verscheen.
      where: {
        and: [
          { date: { greater_than_equal: todayStart } },
          { analyseOnly: { not_equals: true } },
          { isDemo: { not_equals: true } },
        ],
      },
      sort: 'date',
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
    .catch(() => ({ docs: [] as { date?: unknown }[] }))
  const datumVeld = eerstvolgende.docs[0]?.date
  if (!datumVeld) return today
  const d = new Date(String(datumVeld))
  return Number.isNaN(d.getTime()) ? today : dateStrBE(d)
}

/**
 * Laadt alle wedstrijden voor een [start, end)-venster (ISO-instants) + de actueel-live
 * wedstrijden (wanneer dat venster vandaag bevat) en berekent voor elk de afgeleide stand. De
 * stand wordt GEBATCHT opgebouwd (buildScoreboards: enkele queries voor alle wedstrijden samen)
 * i.p.v. per wedstrijd — schaalt naar een vol weekend (100+ wedstrijden). Gedeeld door
 * loadLiveDay (één dag) en loadLiveWeekend (za+zo) hieronder.
 */
function loadRange(start: string, end: string, includeLive: boolean): Promise<DayMatch[]> {
  return geheugen.dagen.haal(`${start}|${end}|${includeLive}`, () => laadRange(start, end, includeLive))
}

async function laadRange(start: string, end: string, includeLive: boolean): Promise<DayMatch[]> {
  const payload = await getPayloadClient()
  // Ruim meteen vervallen demo's op (best-effort) — zo verdwijnen ze ~binnen het uur,
  // ook zonder dat iemand de demo opent.
  await purgeExpiredDemos(payload).catch(() => undefined)
  // Analyse-only én demo-wedstrijden zijn nooit publiek/live zichtbaar.
  const dayRes = await payload.find({
    collection: 'matches',
    where: {
      and: [
        { date: { greater_than_equal: start, less_than: end } },
        { analyseOnly: { not_equals: true } },
        { isDemo: { not_equals: true } },
      ],
    },
    sort: 'date',
    depth: 0,
    limit: 500,
  })

  // Live wedstrijden altijd tonen wanneer het venster vandaag bevat — ook al staat hun datum anders.
  const liveRes = includeLive
    ? await payload.find({
        collection: 'matches',
        where: {
          and: [{ status: { equals: 'live' } }, { analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }],
        },
        depth: 0,
        limit: 100,
      })
    : { docs: [] as (typeof dayRes)['docs'] }

  const seen = new Set<number>()
  const docs = [...liveRes.docs, ...dayRes.docs].filter((m) => {
    if (seen.has(m.id)) return false
    seen.add(m.id)
    return true
  })

  const cards = await buildScoreboards(payload, docs)
  return cardsToDayMatches(docs, cards)
}

// Gedeeld door /live en de startpagina.
export async function loadLiveDay(selected: string, today: string): Promise<DayMatch[]> {
  const { start, end } = dayBounds(selected)
  return loadRange(start, end, selected === today)
}

/** De zaterdag van het weekend waarin `dateStr` valt: za/zo blijft op hetzelfde weekend, een
 *  weekdag springt vooruit naar het eerstvolgende weekend. */
export function weekendZaterdag(dateStr: string): string {
  const wd = brusselsParts(brusselsNoonUtc(dateStr)).weekdayMon0 // 0=ma … 6=zo
  return wd === 6 ? shiftDateStr(dateStr, -1) : shiftDateStr(dateStr, 5 - wd)
}

/** Laadt een heel weekend (zaterdag + zondag) in één keer — de weekend-weergave van het bord. */
export async function loadLiveWeekend(zaterdag: string, today: string): Promise<DayMatch[]> {
  const zondag = shiftDateStr(zaterdag, 1)
  const { start } = dayBounds(zaterdag)
  const { end } = dayBounds(zondag)
  return loadRange(start, end, today >= zaterdag && today <= zondag)
}

/** De kop waaronder een wedstrijd op het bord staat; het zoeken kijkt naar dezelfde tekst. */
const kopVan = (m: Parameters<typeof isBekerMatch>[0] & { reeks?: unknown }): string =>
  isBekerMatch(m) ? `🏆 ${bekerLabel(m)}` : reeksLabel(m.reeks)

/**
 * Zet ruwe match-docs + hun opgebouwde stand (buildScoreboards) om naar het DayMatch-formaat dat
 * het bord tekent. Gedeeld door loadLiveDay hierboven en searchSeizoen hieronder, zodat een
 * wedstrijd er hetzelfde uitziet ongeacht via welk pad ze geladen werd.
 */
function cardsToDayMatches(
  docs: { id: number; date?: unknown; reeks?: unknown; bekerCode?: unknown; bekerRonde?: unknown }[],
  cards: Map<number, ScoreboardData>,
): DayMatch[] {
  // Auto-live: een geplande wedstrijd waarvan het ingestelde uur al voorbij is, tonen we als "live"
  // (ook al heeft nog niemand ze gestart). Instant-vergelijking → tijdzone-onafhankelijk.
  // MAAR: dat venster is begrensd. Een match die uren geleden begon en nooit genoteerd werd, is
  // in werkelijkheid gedaan — die eeuwig "LIVE 0–0" tonen misleidt. Na het venster markeren we ze
  // als "wacht op uitslag": het bord toont dan een uitslag-vraagteken i.p.v. een live-badge, en
  // supporters kunnen de eindstand doorgeven (zie ReportResult op de matchpagina).
  const now = Date.now()

  const days: DayMatch[] = []
  for (const m of docs) {
    const c = cards.get(m.id)
    if (!c) continue // ontbrekende ploeg → overslaan (zoals voorheen)
    const kickoffTs = new Date(m.date as string).getTime()
    const autoLive = c.status === 'scheduled' && kickoffTs <= now && now - kickoffTs < MATCH_ASSUMED_DONE_MS
    const awaitingResult = c.status === 'scheduled' && now - kickoffTs >= MATCH_ASSUMED_DONE_MS
    const hw = c.teams.home
    days.push({
      id: m.id,
      // Bekerwedstrijden groeperen per beker + ronde ("🏆 Beker Hoger Heren · 1/16e finale") i.p.v.
      // allemaal samen onder "Beker"; de kaart krijgt bovendien een bekerbadge (LiveBoard).
      reeks: kopVan(m),
      beker: isBekerMatch(m) ? bekerLabel(m) : undefined,
      time: formatTimeBE(m.date as string),
      kickoff: String(m.date),
      status: autoLive ? 'live' : c.status,
      awaitingResult,
      weather: { plaats: hw.plaats, lat: hw.lat, lng: hw.lng },
      home: { teamId: c.teams.home.id, name: c.teams.home.name, logoUrl: c.teams.home.logoUrl, logoFit: c.teams.home.logoFit, colors: c.teams.home.colors, clubId: c.teams.home.clubId, clubName: c.teams.home.clubName },
      away: { teamId: c.teams.away.id, name: c.teams.away.name, logoUrl: c.teams.away.logoUrl, logoFit: c.teams.away.logoFit, colors: c.teams.away.colors, clubId: c.teams.away.clubId, clubName: c.teams.away.clubName },
      score: c.score,
      crosses: c.crosses,
      timeouts: c.timeouts,
      refereeStops: c.refereeStops,
      scorerId: c.trust.claimActive ? c.trust.scorerId : null,
    })
  }
  return days
}

/**
 * Zoekt "ploeg of reeks" over het HELE seizoen (niet enkel de geselecteerde dag) — voedt de
 * uitgebreide zoekresultaten op /demo/filters: typ je een ploeg/reeks in, dan zie je niet enkel de
 * treffers van vandaag maar ook wat er nog komt en al gespeeld is, elders in de kalender.
 * Zelfde vind-regels als het bord zelf (team-search.ts), enkel niet beperkt tot één dag.
 */
export async function searchSeizoen(query: string, limit = 60): Promise<DayMatch[]> {
  const q = query.trim()
  if (q.length < 2) return []
  // Eerst zoeken in een lichte lijst (enkel namen), dan pas de standen opbouwen van wat getoond wordt. Vroeger
  // werden bij elke toetsaanslag alle wedstrijden mét stand opgebouwd om er hooguit zestig van te tonen.
  const lijst = await geheugen.zoeklijst.haal('alle', laadZoeklijst)
  const ids = lijst.filter((r) => pastBijZoekterm(q, ...r.velden)).slice(0, limit).map((r) => r.id)
  if (ids.length === 0) return []
  const payload = await getPayloadClient()
  const res = await payload.find({ collection: 'matches', where: { id: { in: ids } }, sort: 'date', depth: 0, pagination: false })
  return cardsToDayMatches(res.docs, await buildScoreboards(payload, res.docs))
}

/** Per wedstrijd de teksten waarop gezocht wordt: ploegen, clubs en reeks (of beker). Op datum. */
async function laadZoeklijst(): Promise<ZoekRij[]> {
  const payload = await getPayloadClient()
  const [matches, ploegen, clubs] = await Promise.all([
    payload.find({
      collection: 'matches',
      where: { and: [{ analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }] },
      sort: 'date',
      depth: 0,
      limit: 3000,
      select: { reeks: true, bekerCode: true, bekerRonde: true, homeTeam: true, awayTeam: true },
    }),
    payload.find({ collection: 'teams', depth: 0, pagination: false, select: { name: true, club: true } }),
    payload.find({ collection: 'clubs', depth: 0, pagination: false, select: { name: true } }),
  ]).catch(() => [{ docs: [] }, { docs: [] }, { docs: [] }] as const)

  const clubNaam = new Map(clubs.docs.map((c) => [Number(c.id), c.name]))
  const ploegVelden = new Map(ploegen.docs.map((p) => [Number(p.id), [p.name, clubNaam.get(Number(p.club)) ?? '']]))
  return matches.docs.flatMap((m) => {
    const thuis = ploegVelden.get(Number(m.homeTeam))
    const uit = ploegVelden.get(Number(m.awayTeam))
    return thuis && uit ? [{ id: m.id, velden: [...thuis, ...uit, kopVan(m)] }] : []
  })
}

/**
 * Alle dagen waarop er gespeeld wordt, met hoeveel wedstrijden er die dag staan. Voedt de
 * datumnavigatie: de pijltjes springen naar de volgende dag waar écht iets staat (i.p.v. vier
 * lege dagen door te tikken tot het weekend), en de kiezer toont per dag een teller.
 *
 * Eén query over de hele kalender, met enkel het datumveld — dat weegt niet, ook niet met een
 * volledig seizoen erin.
 */
export function loadSpeeldagen(): Promise<Speeldag[]> {
  return geheugen.speeldagen.haal('alle', laadSpeeldagen)
}

async function laadSpeeldagen(): Promise<Speeldag[]> {
  const payload = await getPayloadClient()
  const res = await payload
    .find({
      collection: 'matches',
      where: { and: [{ analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }] },
      sort: 'date',
      depth: 0,
      pagination: false,
      select: { date: true },
      overrideAccess: true,
    })
    .catch(() => ({ docs: [] as { date?: unknown }[] }))

  const perDag = new Map<string, number>()
  for (const m of res.docs) {
    const ruw = (m as { date?: unknown }).date
    if (!ruw) continue
    const d = new Date(String(ruw))
    if (Number.isNaN(d.getTime())) continue
    const dag = dateStrBE(d)
    perDag.set(dag, (perDag.get(dag) ?? 0) + 1)
  }
  return [...perDag.entries()]
    .map(([datum, aantal]) => ({ datum, aantal }))
    .sort((a, b) => a.datum.localeCompare(b.datum))
}
