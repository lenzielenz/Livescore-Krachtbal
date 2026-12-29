import type { Payload } from 'payload'

import { buildMatchState, recordRefereeStop, recordTimeout } from './match-engine'
import { isSupportersMode } from './score-mode'
import { bladNummers, hoortBijKant, wedstrijdSelectie } from './wedstrijd-selectie'
import {
  buildFixedSimpleScore,
  liveClockSeconds,
  MATCH_ASSUMED_DONE_MS,
  readSimpleScore,
  type SimpleScoreState,
  type SimpleSide,
  tikMoment,
} from './simple-score'
import { haalSpeler, startStand, testData, type TestData, type TestStand, vanTestId, zetKapitein, zetSpeler, zetTeken, zetVeld } from './testspelers'

export { liveClockSeconds, tikMoment }

// Engine voor de SIMPELE aantekenmodus (snelscoremodus). Werkt op een gewone
// `matches`-record maar zonder het worp-/balbezit-model: doelpunten worden als
// +1/+2 weggeschreven in matches.simpleScore. Klok, time-outs, helften en einde
// hergebruiken (waar zinvol) de bestaande match-engine-infrastructuur.

const relId = (v: unknown): number =>
  typeof v === 'object' && v ? Number((v as { id: number }).id) : Number(v)

/**
 * Finished-guard (CLAUDE.md, invariant 3). De aantekentafel verbergt de knoppen bij een afgelopen
 * wedstrijd, maar het endpoint zelf stond open — en sinds supporters mogen meetellen is dat voor
 * élk ingelogd account bereikbaar. Heropenen is de weg terug.
 */
function eisNietAfgelopen(match: { status?: unknown }): void {
  if (match.status === 'finished') {
    throw new Error('Deze wedstrijd is afgelopen — heropen ze eerst om er nog iets aan te wijzigen.')
  }
}

async function loadSimpleMatch(payload: Payload, matchId: number) {
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 })
  return {
    match,
    homeId: relId(match.homeTeam),
    awayId: relId(match.awayTeam),
    score: readSimpleScore(match),
    half: match.currentHalf ?? 1,
    clock: Math.floor(liveClockSeconds(match)),
  }
}

async function writeSimpleScore(payload: Payload, matchId: number, score: SimpleScoreState) {
  await payload.update({
    collection: 'matches',
    id: matchId,
    data: { simpleScore: score as unknown as Record<string, unknown> },
    overrideAccess: true,
  })
  return buildMatchState(payload, matchId)
}

/** Start de wedstrijd in simpele modus en sluit de klok aan op het geplande aanvangsuur. */
export async function startSimpleMatch(payload: Payload, matchId: number) {
  // Veiligheid: één tik start de wedstrijd, dus een dubbele tik mag de klok niet terug op nul
  // zetten — en een afgelopen wedstrijd start je niet opnieuw, die heropen je.
  const huidig = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
  const status = (huidig as { status?: string } | null)?.status
  if (status === 'live') throw new Error('Deze wedstrijd is al gestart.')
  if (status === 'finished') {
    throw new Error('Deze wedstrijd is al afgelopen — heropen ze eerst om verder te doen.')
  }
  // De tik op de klok ís het fluitsignaal: de klok loopt vanaf 00:00. Geen sprong naar het geplande
  // uur — wie te laat tikte, telt er per minuut bij met de −/+-knoppen naast de klok.
  const now = new Date()
  const startSeconds = 0
  await payload.update({
    collection: 'matches',
    id: matchId,
    data: {
      status: 'live',
      currentHalf: 1,
      clockSeconds: startSeconds,
      clockRunning: true,
      clockUpdatedAt: now.toISOString(),
    },
    overrideAccess: true,
  })
  await payload.create({
    collection: 'match-events',
    data: { match: matchId, type: 'half_start', half: 1, gameClock: startSeconds },
    overrideAccess: true,
  })
  return buildMatchState(payload, matchId)
}

/** De speler die scoorde — verplicht in de snel-scoren-modus. */
export interface SimpleScorer {
  id: number
  number?: number
  name?: string
}

/** Registreer een doelpunt (+1 nekworp / +2 rugworp), toegeschreven aan een speler. */
export async function recordSimpleGoal(
  payload: Payload,
  matchId: number,
  side: SimpleSide,
  points: 1 | 2,
  scorer?: SimpleScorer,
  at?: number,
  /** Volgnummer van een testspeler (lib/testspelers.ts); het recht ervoor controleert de route. */
  test?: number,
) {
  const { match, score, half } = await loadSimpleMatch(payload, matchId)
  // Zonder deze controle zette een doelpunt een afgelopen wedstrijd terug live (hieronder), voor elk ingelogd account.
  eisNietAfgelopen(match)
  const moment = tikMoment(at, match.clockUpdatedAt)
  const goalClock = Math.floor(liveClockSeconds(match, moment))
  const teamId = side === 'home' ? relId(match.homeTeam) : relId(match.awayTeam)

  let player: { id: number; shirtNumber?: number | null; name?: string | null; team?: unknown } | null = null
  if (scorer && Number.isFinite(scorer.id) && scorer.id > 0) {
    // Bewaak dat de gekozen speler tot de scorende ploeg behoort.
    player = await payload.findByID({ collection: 'players', id: scorer.id, depth: 0 }).catch(() => null)
    // Een speler uit een lagere ploeg die de coach selecteerde, hoort er ook bij.
    if (!player || teamId == null || !(await hoortBijKant(payload, matchId, side, teamId, player))) {
      throw new Error('Die speler hoort niet bij de scorende ploeg.')
    }
  } else if (test == null && !(await isSupportersMode(payload))) {
    // Geen scorer gekozen: dat mag enkel als de ploeg nóg geen spelers heeft (dan kan je
    // toch al aantekenen en de spelers later aanvullen). Heeft de ploeg wél spelers, dan
    // moet er een gekozen worden — zo blijft de scorerregistratie sluitend bij echte ploegen.
    // In supporters-modus (vrije livescore) noteren we bewust géén scorer: doel is doel.
    const teamPlayers = await payload.count({ collection: 'players', where: { team: { equals: teamId } } }).catch(() => ({ totalDocs: 1 }))
    if (teamPlayers.totalDocs > 0) {
      throw new Error('Selecteer eerst de speler die scoorde.')
    }
  }

  // Een eerste doelpunt zet de wedstrijd live, maar de klok start niet vanzelf: die blijft staan
  // tot de aantekenaar ze aanzet (en met −/+ bijstelt als hij ze vergat).
  if (match.status !== 'live') {
    await payload.update({
      collection: 'matches',
      id: matchId,
      data: { status: 'live' },
      overrideAccess: true,
    })
  }
  score.goals.push({
    side,
    points,
    half,
    clock: goalClock,
    ts: moment,
    ...(test != null ? { test } : {}),
    ...(player ? { scorerId: player.id } : {}),
    ...(player
      ? {
          scorerNumber: bladNummers(await wedstrijdSelectie(payload, matchId)).get(player.id) ?? player.shirtNumber ?? scorer?.number,
          scorerName: typeof player.name === 'string' ? player.name : scorer?.name,
        }
      : {}),
  })
  return writeSimpleScore(payload, matchId, score)
}

/**
 * Neem het laatst geregistreerde doelpunt van de HUIDIGE helft terug. Een afgelopen, door de
 * scheidsrechter bevestigde helft is vergrendeld en kan dus niet meer aangepast worden.
 *
 * Met `side` neem je enkel het laatste doelpunt van díé ploeg weg — dat is wat de ondoen-pijl op
 * elke ploegkaart doet. Zonder `side` valt de keuze op het jongste doelpunt van beide ploegen.
 *
 * We kiezen op `ts`, niet op de volgorde in de lijst: een tik die in de offline-wachtrij bleef
 * staan wordt later toegevoegd dan hij gebeurde, en dan nam de knop iets anders weg dan hij
 * aankondigde. buildMatchState (dat het label maakt) gebruikt hetzelfde criterium.
 */
export async function undoSimpleGoal(payload: Payload, matchId: number, side?: SimpleSide) {
  const { match, score, half } = await loadSimpleMatch(payload, matchId)
  // Finished-guard (CLAUDE.md, invariant 3): een afgelopen wedstrijd muteer je niet meer — die
  // heropen je eerst. Deze weg stond open terwijl de UI de knop enkel verbergt.
  eisNietAfgelopen(match)
  let index = -1
  for (let i = 0; i < score.goals.length; i += 1) {
    const g = score.goals[i]
    if ((Number(g.half) || 1) !== half) continue
    if (side && g.side !== side) continue
    if (index < 0 || g.ts >= score.goals[index].ts) index = i
  }
  if (index < 0) return buildMatchState(payload, matchId)
  score.goals.splice(index, 1)
  return writeSimpleScore(payload, matchId, score)
}

/** Wat er van de testspelers bewaard is; enkel voor wie dat recht heeft (nooit in de publieke stand). */
export async function testDataVan(payload: Payload, matchId: number): Promise<TestData> {
  return testData(readSimpleScore(await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true })))
}

/** Iets aan de testspelers wijzigen: wie op het veld staat, de kapitein, een speler erbij, anders of weg. */
export async function wijzigTest(payload: Payload, matchId: number, body: Record<string, unknown>) {
  const { match, score, half } = await loadSimpleMatch(payload, matchId)
  eisNietAfgelopen(match)
  const side: SimpleSide = body.side === 'away' ? 'away' : 'home'
  const oud = score.test ?? startStand()
  const van = (id: unknown) => {
    const x = vanTestId(id)
    if (x?.side !== side) throw new Error('Die speler hoort niet bij deze ploeg.')
    return x.k
  }
  let test: TestStand
  if (body.action === 'setlineup') {
    const ts = tikMoment(body.at, match.clockUpdatedAt)
    const nu = { live: match.status === 'live', half, clock: Math.floor(liveClockSeconds(match, ts)), ts }
    test = zetVeld(oud, side, (Array.isArray(body.playerIds) ? body.playerIds : []).map(van), nu)
  } else if (body.action === 'setcaptain') test = zetKapitein(oud, side, van(body.playerId))
  else if (body.action === 'testweg') test = haalSpeler(testData(score), side, van(body.playerId))
  else test = zetSpeler(oud, side, { k: body.playerId == null ? null : van(body.playerId), nr: body.nr, naam: body.naam })
  return writeSimpleScore(payload, matchId, { ...score, test })
}

/** Na een testwedstrijd aftekenen: kapitein thuis, kapitein uit en de scheidsrechter. */
export async function tekenTest(payload: Payload, matchId: number, body: Record<string, unknown>) {
  const { match, score } = await loadSimpleMatch(payload, matchId)
  if (match.status !== 'finished') throw new Error('Aftekenen kan na het eindsignaal.')
  return writeSimpleScore(payload, matchId, { ...score, test: zetTeken(score.test ?? startStand(), body.who, body.naam, body.beeld, new Date().toISOString()) })
}

/** Gaat de wedstrijd weer open, dan gelden de handtekeningen niet meer. */
export async function wisTestTekens(payload: Payload, matchId: number) {
  const { score } = await loadSimpleMatch(payload, matchId)
  if (score.test && Object.keys(score.test.tekens).length) await writeSimpleScore(payload, matchId, { ...score, test: { ...score.test, tekens: {} } })
}

/** Pas het aantal kruisjes aan (+1 / −1, niet onder 0). */
export async function adjustSimpleCross(payload: Payload, matchId: number, side: SimpleSide, delta: number) {
  const { match, score } = await loadSimpleMatch(payload, matchId)
  eisNietAfgelopen(match)
  score.crosses[side] = Math.max(0, score.crosses[side] + (delta < 0 ? -1 : 1))
  return writeSimpleScore(payload, matchId, score)
}

/** Pas een time-out aan: +1 (binnen het limiet) of −1 (laatste verwijderen). */
export async function adjustSimpleTimeout(payload: Payload, matchId: number, side: SimpleSide, delta: number) {
  const { match, homeId, awayId, half } = await loadSimpleMatch(payload, matchId)
  eisNietAfgelopen(match)
  const teamId = side === 'home' ? homeId : awayId
  if (delta < 0) {
    const last = await payload.find({
      collection: 'match-events',
      where: {
        and: [
          { match: { equals: matchId } },
          { type: { equals: 'timeout' } },
          { team: { equals: teamId } },
          { half: { equals: half } },
        ],
      },
      sort: '-createdAt',
      depth: 0,
      limit: 1,
    })
    if (last.docs[0]) {
      await payload.delete({ collection: 'match-events', id: last.docs[0].id, overrideAccess: true })
    }
    return buildMatchState(payload, matchId)
  }
  // +1 — hergebruik de bestaande regel (max. 2 per ploeg per helft).
  return recordTimeout(payload, matchId, teamId)
}

/** Scheidsrechter-minuut (onderbreking) aanpassen: +1 toevoegen of −1 (laatste verwijderen). */
export async function adjustRefereeStop(payload: Payload, matchId: number, delta: number) {
  const { match, half } = await loadSimpleMatch(payload, matchId)
  eisNietAfgelopen(match)
  if (delta < 0) {
    const last = await payload.find({
      collection: 'match-events',
      where: {
        and: [{ match: { equals: matchId } }, { type: { equals: 'referee_stop' } }, { half: { equals: half } }],
      },
      sort: '-createdAt',
      depth: 0,
      limit: 1,
    })
    if (last.docs[0]) {
      await payload.delete({ collection: 'match-events', id: last.docs[0].id, overrideAccess: true })
    }
    return buildMatchState(payload, matchId)
  }
  return recordRefereeStop(payload, matchId)
}

/**
 * Wedstrijd gedaan maar niet live aangetekend? Dan geeft een supporter achteraf in één keer de
 * eindstand door. De stand wordt — zoals overal — niet los opgeslagen maar als simpleScore
 * weggeschreven (zelfde primitieve als de uitslagen-import), zodat buildMatchState ze gewoon
 * afleidt. De vertrouwenslaag (score-trust) labelt de uitslag 🟡 tot supporters bevestigen.
 */
export async function reportFinalResult(payload: Payload, matchId: number, home: number, away: number) {
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 })
  if ((match as { analyseOnly?: boolean }).analyseOnly) {
    throw new Error('Analyse-opnames hebben geen publieke uitslag.')
  }
  if (match.status === 'finished') {
    throw new Error('Deze wedstrijd is al afgesloten. Klopt de uitslag niet? Betwist ze dan onder het scorebord.')
  }
  if (match.status === 'live') {
    throw new Error('Deze wedstrijd wordt live aangetekend — geef doelpunten door via het aantekenscherm.')
  }
  // Pas ná het aangenomen-gedaan-venster: tot dan kan de match in werkelijkheid nog bezig zijn
  // (auto-live op het bord) en hoort de score via het aantekenscherm te lopen, niet als eindstand.
  const kickoff = match.date ? new Date(match.date as string).getTime() : NaN
  if (!Number.isFinite(kickoff) || Date.now() < kickoff + MATCH_ASSUMED_DONE_MS) {
    throw new Error('Een uitslag doorgeven kan pas als de wedstrijd zeker gedaan is — teken ze anders gewoon live aan.')
  }
  if (![home, away].every((n) => Number.isInteger(n) && n >= 0 && n <= 199)) {
    throw new Error('Geef een geldige eindstand op (gehele cijfers, 0–199).')
  }
  // Dubbele bron uitsluiten: zijn er al worp-events of snelscore-doelpunten geregistreerd,
  // dan loopt de uitslag via die notatie en niet via dit formulier.
  const thrown = await payload
    .count({ collection: 'throws', where: { match: { equals: matchId } } })
    .catch(() => ({ totalDocs: 0 }))
  if (thrown.totalDocs > 0 || readSimpleScore(match).goals.length > 0) {
    throw new Error('Deze wedstrijd heeft al genoteerde doelpunten — pas de score aan via het aantekenscherm.')
  }
  // Status → finished zet server-side automatisch finishedAt (hook op Matches), waarmee ook het
  // bevestig-/betwistvenster van de vertrouwenslaag opent.
  await payload.update({
    collection: 'matches',
    id: matchId,
    data: {
      status: 'finished',
      currentHalf: 2,
      clockRunning: false,
      simpleScore: buildFixedSimpleScore(home, away) as unknown as Record<string, unknown>,
    },
    overrideAccess: true,
  })
  return buildMatchState(payload, matchId)
}

/**
 * De eindstand van het NOODBLAD (papier) ingeven — enkel de federatie (de route bewaakt dat).
 * Anders dan reportFinalResult mag dit ook op een wedstrijd die half aangetekend werd en daarna
 * op papier verder ging (toestel uitgevallen): wat er al digitaal genoteerd stond blijft staan,
 * het verschil komt erbij als doelpunten zonder scorer (die staan enkel op papier). Is de
 * papieren stand lager dan wat er al genoteerd was, dan klopte de digitale notatie niet: met
 * `vervang` wordt dan de hele stand door die van het papier vervangen.
 */
export async function papierenUitslag(
  payload: Payload,
  matchId: number,
  home: number,
  away: number,
  vervang = false,
) {
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true })
  if ((match as { analyseOnly?: boolean }).analyseOnly) throw new Error('Analyse-opnames hebben geen publieke uitslag.')
  if (match.status === 'finished') throw new Error('Deze wedstrijd is al afgesloten — heropen ze eerst.')
  if ((match as { afgelast?: boolean }).afgelast) throw new Error('Deze wedstrijd is afgelast — plan ze eerst opnieuw.')
  if (![home, away].every((n) => Number.isInteger(n) && n >= 0 && n <= 199)) {
    throw new Error('Geef een geldige eindstand op (gehele cijfers, 0–199).')
  }
  const kickoff = match.date ? new Date(match.date as string).getTime() : NaN
  if (match.status !== 'live' && (!Number.isFinite(kickoff) || Date.now() < kickoff)) {
    throw new Error('Deze wedstrijd is nog niet begonnen.')
  }
  const worpen = await payload.count({ collection: 'throws', where: { match: { equals: matchId } } }).catch(() => ({ totalDocs: 0 }))
  if (worpen.totalDocs > 0) throw new Error('Deze wedstrijd werd met het veldschema aangetekend — corrigeer ze daar.')

  const score = readSimpleScore(match)
  const al = { home: 0, away: 0 }
  for (const g of score.goals) al[g.side] += g.points
  let nieuw: SimpleScoreState
  if (home < al.home || away < al.away) {
    if (!vervang) {
      throw new Error(
        `Op het toestel stond al ${al.home}–${al.away}: hoger dan het papier. Klopt het papier, bevestig dan dat de digitale stand vervangen wordt.`,
      )
    }
    nieuw = { ...buildFixedSimpleScore(home, away), crosses: score.crosses }
  } else {
    nieuw = { ...score, goals: [...score.goals] }
    const half = Math.max(1, match.currentHalf ?? 1)
    let ts = Date.now()
    for (const side of ['home', 'away'] as const) {
      for (let k = (side === 'home' ? home : away) - al[side]; k > 0; k--) {
        nieuw.goals.push({ side, points: 1, half, clock: 0, ts: ts++ })
      }
    }
  }
  await payload.update({
    collection: 'matches',
    id: matchId,
    data: {
      status: 'finished',
      currentHalf: 2,
      clockRunning: false,
      simpleScore: nieuw as unknown as Record<string, unknown>,
    },
    overrideAccess: true,
  })
  return buildMatchState(payload, matchId)
}

/** Beëindig de huidige helft en start meteen de volgende (zonder balbezit). */
export async function advanceSimpleHalf(payload: Payload, matchId: number) {
  const { match, half, clock } = await loadSimpleMatch(payload, matchId)
  eisNietAfgelopen(match)
  // Krachtbal kent twee helften. Een tweede tik op "volgende helft" (traag toestel, dubbel
  // getikt, of een heruitzending zonder opId) maakte vroeger een 3e helft aan.
  if (half >= 2) throw new Error('De 2e helft loopt al — beëindig de wedstrijd met "Einde".')
  await payload.create({
    collection: 'match-events',
    data: { match: matchId, type: 'half_end', half, gameClock: clock },
    overrideAccess: true,
  })
  const next = half + 1
  await payload.update({
    collection: 'matches',
    id: matchId,
    data: { currentHalf: next, clockSeconds: 0, clockRunning: false },
    overrideAccess: true,
  })
  await payload.create({
    collection: 'match-events',
    data: { match: matchId, type: 'half_start', half: next, gameClock: 0 },
    overrideAccess: true,
  })
  return buildMatchState(payload, matchId)
}
