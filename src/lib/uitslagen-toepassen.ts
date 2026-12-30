import type { Payload } from 'payload'

import { competitionWhere } from './analyse-access'
import { brusselsWallUtc } from './datetime'
import { dedupeKey } from './dedupe'
import type { UitgesteldeWedstrijd } from './federatie-uitslagen'
import { namenVan } from './ploeg-reeksen'
import { isPlayed, type RawResult } from './results-import'
import { buildFixedSimpleScore, EMPTY_SIMPLE_SCORE, readSimpleScore } from './simple-score'

// Officiële uitslagen op onze kalender toepassen.
//
// Het gevaarlijke aan een AUTOMATISCHE import is dat ze wedstrijden overschrijft die we zelf
// registreerden. Twee redenen om dat nooit te doen:
//  1. `simpleScore` wordt in de match-state OPGETELD bij de score uit de worpen. Een geïmporteerde
//     eindstand op een wedstrijd die met het veldschema aangetekend werd, verdubbelt dus de stand.
//  2. Het wedstrijdblad is het officiële document. Wat daar afgetekend is, gaat vóór een
//     webpagina.
//
// Daarom: enkel wedstrijden aanvullen die bij ons nog géén eigen registratie hebben. De rest wordt
// gerapporteerd, niet stilzwijgend overgeslagen — zo zie je meteen wanneer twee bronnen uiteenlopen.
//
// "Eigen registratie" = alles wat iemand bij ons manueel ingaf: worpen, een ingediend of
// afgetekend wedstrijdblad, een gemeld forfait, of een score die met de hand (zonder import)
// werd ingevuld. Wat wél uit de import komt (autoImported), volgt de federatie: ook als die haar
// uitslag later verbetert, er achteraf een forfait van maakt, of de wedstrijd uitstelt.

export interface UitslagRapport {
  /** Rijen met een echte uitslag (vrije weekends en niet-gespeelde eruit). */
  gespeeld: number
  /** Rijen die we aan een wedstrijd in onze kalender konden koppelen. */
  gekoppeld: number
  /** Wedstrijden waarvan de uitslag (zou worden) weggeschreven. */
  bijgewerkt: number
  /** Stond hier al met exact dezelfde uitslag. */
  ongewijzigd: number
  /** Overgeslagen omdat wij ze zelf aantekenden (worpen of ingediend wedstrijdblad). */
  zelfAangetekend: string[]
  /** Onze stand verschilt van die van de federatie — vraagt een menselijke blik. */
  conflicten: string[]
  /** Geïmporteerde uitslagen teruggezet naar gepland: de federatie toont de wedstrijd als uitgesteld. */
  teruggezet: string[]
  /** Niet teruggevonden in onze kalender. */
  onbekend: string[]
  /** Reekscodes die we niet kennen. */
  reeksOnbekend: string[]
  voorbeelden: string[]
  fouten: string[]
}

const rel = (v: unknown): number | null =>
  v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null

const leeg = (): UitslagRapport => ({
  gespeeld: 0,
  gekoppeld: 0,
  bijgewerkt: 0,
  ongewijzigd: 0,
  zelfAangetekend: [],
  conflicten: [],
  teruggezet: [],
  onbekend: [],
  reeksOnbekend: [],
  voorbeelden: [],
  fouten: [],
})

/** De echte aftrap, als de wedstrijd bij ons nog later gepland staat dan nu. */
function gespeeldOp(gepland: string, r: RawResult): string | null {
  if (!r.date || new Date(gepland).getTime() <= Date.now()) return null
  const [j, m, d] = r.date.split('-').map(Number)
  const [u, min] = /^\d{1,2}:\d{2}/.test(r.time) ? r.time.split(':').map(Number) : [12, 0]
  const op = brusselsWallUtc(j!, m!, d!, u!, min!)
  return op.getTime() < Date.now() ? op.toISOString() : null
}

/** Hoeveel dagen een wedstrijd verschoven mag zijn en tóch dezelfde wedstrijd is. */
const DAG_MARGE = 7
const DAG_MS = 24 * 60 * 60 * 1000

/**
 * Past de gelezen uitslagen toe. Zonder `commit` verandert er niets — dan is dit een voorbeschouwing
 * die exact hetzelfde rapport oplevert als de echte uitvoering.
 */
export async function pasUitslagenToe(
  payload: Payload,
  rijen: RawResult[],
  opties: { commit?: boolean; uitgesteld?: UitgesteldeWedstrijd[] } = {},
): Promise<UitslagRapport> {
  const commit = opties.commit === true
  const rapport = leeg()
  const gespeeld = rijen.filter(isPlayed)
  const uitgesteld = (opties.uitgesteld ?? []).filter((u) => u.reeks)
  rapport.gespeeld = gespeeld.length
  if (gespeeld.length === 0 && uitgesteld.length === 0) return rapport

  // Ploegen per (naam, reeks). We maken hier bewust géén nieuwe ploegen aan: de kalender staat al
  // in het platform, en een tikfout in een naam mag geen spookploeg opleveren. Wat niet matcht,
  // komt in het rapport.
  const teamsRes = await payload
    .find({ collection: 'teams', where: competitionWhere(), depth: 0, limit: 5000, overrideAccess: true })
    .catch(() => ({ docs: [] as Record<string, unknown>[] }))
  // Naamsleutel zoals de seizoensimport en de opkuistool (lib/dedupe.ts): hoofdletters,
  // leestekens en spaties tellen niet mee. Met de vroegere sleutel (enkel kleine letters) vond
  // "Buffalo s Sijsele" (federatie) onze "Buffalo's Sijsele" niet, en bleven haar uitslagen liggen.
  const teamsPerNaam = new Map<string, { id: number; reeks: string }[]>()
  for (const t of teamsRes.docs) {
    // Ook onder de naam en reeks van vóór een herverdeling: een uitgestelde U12 A-wedstrijd hoort nog altijd bij haar.
    for (const n of namenVan(t)) {
      const key = dedupeKey(n.naam)
      if (!key) continue
      const arr = teamsPerNaam.get(key) ?? []
      arr.push({ id: (t as { id: number }).id, reeks: n.reeks })
      teamsPerNaam.set(key, arr)
    }
  }
  // Alle ploegen met die naam in die reeks (oudste eerst). Staat een ploeg er dubbel in (nog niet
  // opgekuist), dan zoeken we de wedstrijd bij elk van hen i.p.v. blind de nieuwste te nemen.
  const zoekPloegen = (naam: string, reeks: string): number[] => {
    const lijst = teamsPerNaam.get(dedupeKey(naam)) ?? []
    const inReeks = lijst.filter((x) => x.reeks === reeks).map((x) => x.id).sort((a, b) => a - b)
    if (inReeks.length) return inReeks
    // Zonder reeks-treffer enkel accepteren als de naam over het hele platform uniek is.
    return new Set(lijst.map((x) => x.id)).size === 1 ? [lijst[0].id] : []
  }

  // Onze wedstrijden van de betrokken reeksen, geïndexeerd op ploegenpaar.
  const reeksen = [...new Set([...gespeeld, ...uitgesteld].map((r) => r.reeks).filter((x): x is string => !!x))]
  const matchRes = reeksen.length
    ? await payload
        .find({ collection: 'matches', where: { reeks: { in: reeksen } }, depth: 0, limit: 8000, overrideAccess: true })
        .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    : { docs: [] as Record<string, unknown>[] }
  type Wedstrijd = { id: number; date: string; status: string; simpleScore: unknown; autoImported: boolean }
  const perPaar = new Map<string, Wedstrijd[]>()
  for (const m of matchRes.docs) {
    if ((m as { analyseOnly?: boolean }).analyseOnly) continue
    const hid = rel((m as { homeTeam?: unknown }).homeTeam)
    const aid = rel((m as { awayTeam?: unknown }).awayTeam)
    if (hid == null || aid == null) continue
    const key = `${String((m as { reeks?: unknown }).reeks ?? '')}|${hid}|${aid}`
    const arr = perPaar.get(key) ?? []
    arr.push({
      id: (m as { id: number }).id,
      date: String((m as { date?: unknown }).date ?? ''),
      status: String((m as { status?: unknown }).status ?? ''),
      simpleScore: (m as { simpleScore?: unknown }).simpleScore,
      autoImported: (m as { autoImported?: unknown }).autoImported === true,
    })
    perPaar.set(key, arr)
  }

  // Welke van onze wedstrijden hebben een EIGEN registratie? Die blijven onaangeroerd.
  const alleIds = [...perPaar.values()].flat().map((m) => m.id)
  const metWorpen = new Set<number>()
  const metBlad = new Set<number>()
  if (alleIds.length) {
    const worpen = await payload
      .find({ collection: 'throws', where: { match: { in: alleIds } }, depth: 0, pagination: false, select: { match: true }, overrideAccess: true })
      .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    for (const t of worpen.docs) {
      const mid = rel((t as { match?: unknown }).match)
      if (mid != null) metWorpen.add(mid)
    }
    const bladen = await payload
      .find({ collection: 'matchsheets', where: { match: { in: alleIds } }, depth: 0, limit: 8000, overrideAccess: true })
      .catch(() => ({ docs: [] as Record<string, unknown>[] }))
    for (const s of bladen.docs) {
      const forfait = (s as { forfait?: { uitslag?: unknown } }).forfait?.uitslag
      const gemeldForfait = typeof forfait === 'string' && forfait !== 'geen'
      if (String((s as { status?: unknown }).status ?? 'concept') === 'concept' && !gemeldForfait) continue
      const mid = rel((s as { match?: unknown }).match)
      if (mid != null) metBlad.add(mid)
    }
  }
  /** Manueel ingegeven: worpen, een (ingediend) blad of gemeld forfait, of een score die niet uit de import komt. */
  const isManueel = (m: Wedstrijd): boolean =>
    metWorpen.has(m.id) || metBlad.has(m.id) || (!m.autoImported && readSimpleScore({ simpleScore: m.simpleScore }).goals.length > 0)

  const kandidatenVoor = (reeks: string, thuisIds: number[], uitIds: number[], datum: string, vrij: Set<number>): Wedstrijd | undefined => {
    const kandidaten = thuisIds
      .flatMap((hid) => uitIds.flatMap((aid) => perPaar.get(`${reeks}|${hid}|${aid}`) ?? []))
      .filter((m) => !vrij.has(m.id))
    let w: Wedstrijd | undefined = kandidaten.find((m) => m.date.slice(0, 10) === datum)
    if (!w && datum) {
      const doel = new Date(`${datum}T12:00:00`).getTime()
      w = kandidaten
        .map((m) => ({ m, afstand: Math.abs(new Date(m.date).getTime() - doel) }))
        .filter((x) => Number.isFinite(x.afstand) && x.afstand <= DAG_MARGE * DAG_MS)
        .sort((a, b) => a.afstand - b.afstand)[0]?.m
    }
    // Verder verplaatst dan een week: een wedstrijd schuift op, niet vooruit — de dichtstbijzijnde
    // vroegere wedstrijd van dat paar (in reeksen waar ploegen elkaar drie keer treffen, is er meer dan één).
    if (!w && datum) {
      w = kandidaten
        .filter((m) => m.date && m.date.slice(0, 10) < datum)
        .sort((a, b) => b.date.localeCompare(a.date))[0]
    }
    if (!w && kandidaten.length === 1) w = kandidaten[0]
    return w
  }
  /** Wedstrijden die in deze run al een uitslag kregen: een "Uitg." op een oude datum raakt ze niet meer. */
  const behandeld = new Set<number>()

  // Chronologisch: een vroegere wedstrijd van een paar claimt eerst haar eigen wedstrijd, vóór een
  // latere (verplaatste) uitslag van hetzelfde paar op zoek gaat naar een vroegere kandidaat.
  const opDatum = [...gespeeld].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
  for (const r of opDatum) {
    if (!r.reeks) {
      if (!rapport.reeksOnbekend.includes(r.reeksCode)) rapport.reeksOnbekend.push(r.reeksCode)
      continue
    }
    const omschrijving = `${r.date || '?'} · ${r.home} ${r.homeScore}–${r.awayScore} ${r.away} (${r.reeks})`
    const thuisIds = zoekPloegen(r.home, r.reeks)
    const uitIds = zoekPloegen(r.away, r.reeks)
    if (!thuisIds.length || !uitIds.length) {
      if (rapport.onbekend.length < 60) rapport.onbekend.push(omschrijving)
      continue
    }

    // Zelfde ploegen in dezelfde reeks: eerst exact op datum, anders de dichtstbijzijnde binnen
    // een week (een verplaatste wedstrijd houdt bij de federatie soms de oude datum).
    const wedstrijd = kandidatenVoor(r.reeks, thuisIds, uitIds, r.date, behandeld)
    if (!wedstrijd) {
      if (rapport.onbekend.length < 60) rapport.onbekend.push(omschrijving)
      continue
    }
    behandeld.add(wedstrijd.id)
    rapport.gekoppeld++

    if (isManueel(wedstrijd)) {
      // Manueel ingegeven blijft staan — maar een afwijking tonen we wel.
      const eigen = readSimpleScore({ simpleScore: wedstrijd.simpleScore })
      const t = eigen.goals.filter((g) => g.side === 'home').reduce((n, g) => n + g.points, 0)
      const u = eigen.goals.filter((g) => g.side === 'away').reduce((n, g) => n + g.points, 0)
      const verschil = !metWorpen.has(wedstrijd.id) && eigen.goals.length > 0 && (t !== r.homeScore || u !== r.awayScore)
      if (rapport.zelfAangetekend.length < 60) rapport.zelfAangetekend.push(verschil ? `${omschrijving} — bij ons ${t}–${u}` : omschrijving)
      continue
    }

    // Staat er al een (eerder geïmporteerde) uitslag? Vergelijken i.p.v. blind overschrijven.
    const huidig = readSimpleScore({ simpleScore: wedstrijd.simpleScore })
    const eigenThuis = huidig.goals.filter((g) => g.side === 'home').reduce((n, g) => n + g.points, 0)
    const eigenUit = huidig.goals.filter((g) => g.side === 'away').reduce((n, g) => n + g.points, 0)
    const heeftScore = huidig.goals.length > 0
    // Vroeger gespeeld dan gepland: een gespeelde wedstrijd kan niet in de toekomst liggen, dus ze krijgt de echte datum.
    const datum = gespeeldOp(wedstrijd.date, r)
    if (heeftScore && eigenThuis === r.homeScore && eigenUit === r.awayScore && wedstrijd.status === 'finished') {
      rapport.ongewijzigd++
      if (commit && datum) await payload.update({ collection: 'matches', id: wedstrijd.id, data: { date: datum }, overrideAccess: true }).catch(() => null)
      continue
    }
    if (heeftScore && (eigenThuis !== r.homeScore || eigenUit !== r.awayScore)) {
      // Onze stand wijkt af. De federatie is de officiële bron, dus we nemen ze over — maar we
      // melden het, want dit is precies het geval dat iemand moet zien.
      if (rapport.conflicten.length < 60) {
        rapport.conflicten.push(`${omschrijving} — bij ons ${eigenThuis}–${eigenUit}`)
      }
    }

    rapport.bijgewerkt++
    if (rapport.voorbeelden.length < 10) rapport.voorbeelden.push(omschrijving)
    if (!commit) continue
    try {
      await payload.update({
        collection: 'matches',
        id: wedstrijd.id,
        data: {
          status: 'finished',
          simpleScore: buildFixedSimpleScore(r.homeScore, r.awayScore) as unknown as Record<string, unknown>,
          autoImported: true,
          ...(datum ? { date: datum } : {}),
        },
        overrideAccess: true,
      })
    } catch (e) {
      if (rapport.fouten.length < 10) rapport.fouten.push(`${omschrijving}: ${(e as Error).message}`)
      rapport.bijgewerkt--
    }
  }

  // Uitgestelde wedstrijden: stond er een GEÏMPORTEERDE uitslag op (vaak een forfait dat de federatie
  // eerst toonde en daarna introk), dan gaat de wedstrijd terug naar gepland. Een forfait vervalt
  // bij uitstel (RCVK item 34). Manueel ingegeven wedstrijden blijven onaangeroerd.
  for (const u of uitgesteld) {
    const thuisIds = zoekPloegen(u.home, u.reeks!)
    const uitIds = zoekPloegen(u.away, u.reeks!)
    if (!thuisIds.length || !uitIds.length || !u.date) continue
    const doel = new Date(`${u.date}T12:00:00`).getTime()
    const paar = thuisIds
      .flatMap((hid) => uitIds.flatMap((aid) => perPaar.get(`${u.reeks}|${hid}|${aid}`) ?? []))
      .filter((m) => !behandeld.has(m.id))
    // Binnen een week van de datum, of — eerst verplaatst, dan uitgesteld — de enige wedstrijd van dat paar.
    const w =
      paar
        .filter((m) => Math.abs(new Date(m.date).getTime() - doel) <= DAG_MARGE * DAG_MS)
        .sort((a, b) => Math.abs(new Date(a.date).getTime() - doel) - Math.abs(new Date(b.date).getTime() - doel))[0] ??
      (paar.length === 1 ? paar[0] : undefined)
    if (!w || w.status !== 'finished' || isManueel(w)) continue
    const huidig = readSimpleScore({ simpleScore: w.simpleScore })
    // Een geïmporteerde uitslag, of een "afgelopen" wedstrijd zonder enige ingave (0–0 zonder data).
    if (!w.autoImported && huidig.goals.length > 0) continue
    behandeld.add(w.id)
    const t = huidig.goals.filter((g) => g.side === 'home').reduce((n, g) => n + g.points, 0)
    const a = huidig.goals.filter((g) => g.side === 'away').reduce((n, g) => n + g.points, 0)
    if (rapport.teruggezet.length < 60) rapport.teruggezet.push(`${u.date} · ${u.home} – ${u.away} (${u.reeks}): uitgesteld, bij ons stond ${t}–${a}`)
    if (!commit) continue
    try {
      await payload.update({
        collection: 'matches',
        id: w.id,
        data: { status: 'scheduled', simpleScore: EMPTY_SIMPLE_SCORE as unknown as Record<string, unknown>, autoImported: false },
        overrideAccess: true,
      })
    } catch (e) {
      if (rapport.fouten.length < 10) rapport.fouten.push(`${u.home} – ${u.away}: ${(e as Error).message}`)
    }
  }

  return rapport
}
