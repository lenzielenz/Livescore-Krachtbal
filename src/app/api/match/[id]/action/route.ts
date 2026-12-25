import { isFederationLevel } from '@/lib/access'
import { authUser, correctionBlockedReason, mayCorrectMatch, mayScoreMatch, refereeMayHandleMatch } from '@/lib/api-auth'
import { beoordeelReset } from '@/lib/match-reset-policy'
import { withLock } from '@/lib/async-mutex'
import { withDbLock } from '@/lib/db-lock'
import {
  advanceHalf,
  endHalf,
  finishMatch,
  matchResetImpact,
  recordRefereeStop,
  startNextHalf,
  recordPass,
  recordThrow,
  recordTimeout,
  reopenMatch,
  resetMatch,
  setCaptain,
  setClock,
  setLineup,
  startFreeThrow,
  startMatch,
  substitute,
  undoLastThrow,
} from '@/lib/match-engine'
import { bladIngediend, volgBladStatus, wisNaHeropenen } from '@/lib/blad-status'
import { getMatchReadiness } from '@/lib/matchsheet-data'
import { notifyGoalScored } from '@/lib/match-notify'
import { missingSteps } from '@/lib/match-readiness'
import { matchStartBlockedReason } from '@/lib/match-start-window'
import { getPayloadClient } from '@/lib/payload-client'
import { isSupportersMode } from '@/lib/score-mode'
import { aantekenClaim, claimScorer, sanitizeTrust } from '@/lib/score-trust'
import { aanwezigMelden, noteContribution, userTrustScore, wedstrijdOvernemen, writeMatchTrust } from '@/lib/score-trust-store'
import {
  adjustRefereeStop,
  adjustSimpleCross,
  adjustSimpleTimeout,
  advanceSimpleHalf,
  papierenUitslag,
  recordSimpleGoal,
  reportFinalResult,
  startSimpleMatch,
  tekenTest,
  testDataVan,
  undoSimpleGoal,
  wijzigTest,
  wisTestTekens,
} from '@/lib/simple-match-engine'
import { vanTestId } from '@/lib/testspelers'
import { testRecht } from '@/lib/testspelers-server'

/** Acties die de wedstrijd live zetten, afsluiten, heropenen of terugzetten. */
const STATUS_ACTIES = new Set(['start', 'finish', 'reopen', 'reset', 'simplestart', 'simplegoal', 'simplehalf', 'half', 'reportresult', 'papierenuitslag'])

// Eén POST-endpoint dat aantekenaar-acties dispatcht op het veld `action`.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const matchId = Number(id)
  if (!Number.isFinite(matchId)) {
    return Response.json({ error: 'Ongeldig match-id' }, { status: 400 })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Ongeldige JSON' }, { status: 400 })
  }

  const action = String(body.action ?? '')
  try {
    const payload = await getPayloadClient()

    // Auth: enkel een gemachtigde aantekenaar mag muteren. De engine draait overrideAccess,
    // dus dit is de enige beschermlaag (zie AUDIT-2026-06.md §4).
    const user = await authUser(payload, req)
    if (!(await mayScoreMatch(payload, user, matchId))) {
      return Response.json(
        { error: user ? 'Geen rechten om deze wedstrijd aan te tekenen.' : 'Niet ingelogd.' },
        { status: user ? 403 : 401 },
      )
    }

    // Testspelers (negatief id, lib/testspelers.ts) zijn er enkel voor wie dat recht kreeg. Zij krijgen bij elk antwoord
    // ook wat er van de test bewaard is; anderen nooit, want daar staan zelf ingetikte namen in.
    const magTesten = (await testRecht(payload, user)) != null
    const metTest = action.startsWith('test') || Number(body.playerId) < 0 || (Array.isArray(body.playerIds) && body.playerIds.some((x) => Number(x) < 0))
    if (metTest && !magTesten) return Response.json({ error: 'Je mag niet met testspelers aantekenen.' }, { status: 403 })

    // Hartslag en overnemen raken de wedstrijd zelf niet (enkel wie aantekent): buiten het
    // wedstrijdslot en de opId-administratie. Zie overneemWeigering in score-trust.ts.
    if (action === 'aanwezig' || action === 'overnemen') {
      const uid = typeof user?.id === 'number' ? user.id : null
      if (uid == null) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
      if (action === 'aanwezig') {
        await aanwezigMelden(payload, matchId, uid)
        return Response.json({ ok: true })
      }
      const weigering = await wedstrijdOvernemen(
        payload,
        matchId,
        { id: uid, name: String((user as { name?: unknown })?.name ?? '').trim() || 'Aantekenaar' },
        { scheidsrechter: await refereeMayHandleMatch(payload, user, matchId), federatie: isFederationLevel(user) },
      )
      if (weigering) return Response.json({ error: weigering }, { status: 409 })
      return Response.json({ ok: true })
    }

    // Serialiseer alle mutaties op dezelfde wedstrijd: in-process mutex (zelfde instance) +
    // Postgres advisory lock (cross-instance). Voorkomt throw/undo-races (AUDIT §2).
    const actorId = typeof user?.id === 'number' ? user.id : undefined
    return await withLock(`match:${matchId}`, () => withDbLock(payload, 'match', matchId, async () => {
    // Idempotentie (offline-hardening): elke muterende actie draagt een client-gegenereerde `opId`.
    // Is die al verwerkt, dan geven we exact dezelfde response terug zónder de actie opnieuw toe te
    // passen. Cruciaal bij wegvallend netwerk: de offline-wachtrij levert at-least-once, dus een
    // worp/doelpunt/undo die de server al verwerkte (maar waarvan het antwoord verloren ging) mag
    // bij heruitzending niet dubbel tellen. Acties zonder opId (oudere clients) lopen ongewijzigd.
    const opId = typeof body.opId === 'string' && body.opId ? body.opId : null
    if (opId) {
      const prior = await payload.find({
        collection: 'processed-ops',
        where: { opId: { equals: opId } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const seen = prior.docs[0] as { response?: unknown } | undefined
      if (seen) return Response.json(seen.response ?? { ok: true, deduped: true })
    }

    // Eén aantekenaar per lopende wedstrijd. Wie de wedstrijd startte (of als eerste op een lopende
    // wedstrijd aantekende), houdt ze vast tot het einde; iedereen anders krijgt hier nee. Enkel
    // "Wedstrijd was nog niet bezig" (reset) geeft de wedstrijd vrij — resetMatch wist de claim.
    // De claim wordt na de actie nog binnen het slot weggeschreven: zo kunnen twee mensen die op
    // hetzelfde moment op start tikken niet allebei beginnen, en een mislukte start (te vroeg, blad
    // niet klaar) claimt niets. Admin/federatie blijven erdoor kunnen als noodrem (een aantekenaar
    // die vertrok zonder terug te zetten).
    const claim = await liveClaim(payload, matchId, action, user)
    if (claim.blokkade) return Response.json({ error: claim.blokkade }, { status: 409 })

    // Startcontrole: opstellingen + scheidsrechtersakkoord (of demo). Geldt voor élke manier van
    // starten — het veldschema (start), de snelscore (simplestart) en een eerste doelpunt dat de
    // wedstrijd live zet (simplegoal). Zonder dat laatste kon de federatieflow via het
    // snelscorescherm overgeslagen worden. In supportersmodus is elke wedstrijd startklaar (zie
    // matchsheet-data.ts). Een admin/federatie mag de controle bewust overslaan (allowUnready).
    const startControle = async (): Promise<Response | null> => {
      const readiness = await getMatchReadiness(payload, matchId)
      if (readiness.ready || (isFederationLevel(user) && body.allowUnready === true)) return null
      return Response.json(
        { error: `Nog niet klaar om te starten: ${missingSteps(readiness).join(', ')}.`, readiness },
        { status: 409 },
      )
    }

    // Een ingediend blad ligt vast, en de uitslag die erop staat dus ook.
    if ((action === 'reopen' || action === 'reset') && (await bladIngediend(payload, matchId))) {
      return Response.json({ error: 'Het wedstrijdblad is ingediend. Klopt er iets niet, dien dan een klacht in.' }, { status: 409 })
    }

    let result: unknown
    switch (action) {
      case 'start': {
        const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true })
        const teVroeg = matchStartBlockedReason(match)
        if (teVroeg) return Response.json({ error: teVroeg }, { status: 409 })
        const nietKlaar = await startControle()
        if (nietKlaar) return nietKlaar
        result = await startMatch(payload, matchId, Number(body.startingTeamId))
        break
      }
      case 'throw': {
        const r = await recordThrow(payload, {
          matchId,
          playerId: Number(body.playerId),
          type: body.type === 'rug' ? 'rug' : 'nek',
          point: { x: Number(body.x), y: Number(body.y) },
          tapCount: body.tapCount === 2 ? 2 : 1,
          touchedBeforeOut: Boolean(body.touchedBeforeOut),
          originX: body.originX !== undefined && body.originX !== null ? Number(body.originX) : undefined,
          gameClock: body.gameClock !== undefined ? Number(body.gameClock) : undefined,
          caughtById: body.caughtById !== undefined && body.caughtById !== null ? Number(body.caughtById) : undefined,
          tappedById: body.tappedById !== undefined && body.tappedById !== null ? Number(body.tappedById) : undefined,
          actorId,
        })
        // Doelpunt → fans van de scorende club een push sturen (fire-and-forget).
        if (r.outcome === 'goal') notifyGoalScored({ matchId, playerId: Number(body.playerId) })
        result = r
        break
      }
      case 'pass':
        // Pass (§6.10): verbruikt geen werpbeurt, verlegt enkel de werpplaats.
        result = await recordPass(payload, {
          matchId,
          playerId: Number(body.playerId),
          point: { x: Number(body.x), y: Number(body.y) },
          gameClock: body.gameClock !== undefined ? Number(body.gameClock) : undefined,
          actorId,
        })
        break
      case 'undo':
        result = await undoLastThrow(payload, matchId)
        break
      case 'clock':
        result = await setClock(payload, matchId, {
          running: body.running !== undefined ? Boolean(body.running) : undefined,
          seconds: body.seconds !== undefined ? Number(body.seconds) : undefined,
        })
        break
      case 'half':
        result = await advanceHalf(payload, matchId)
        break
      case 'endhalf':
        result = await endHalf(payload, matchId)
        break
      case 'starthalf':
        result = await startNextHalf(payload, matchId)
        break
      case 'finish':
        result = await finishMatch(payload, matchId)
        break
      case 'reopen': {
        // Per ongeluk op "Einde" gedrukt terwijl er nog gespeeld wordt. Heropenen wist niets, maar
        // het raakt wel een vastgelegde eindstand: enkel wie een echte aantekenrol draagt.
        const blokkade = await correctionBlockedReason(payload, user, matchId, 'heropenen')
        if (blokkade) return Response.json({ error: blokkade }, { status: 403 })
        result = await reopenMatch(payload, matchId)
        await wisTestTekens(payload, matchId)
        await wisNaHeropenen(payload, matchId)
        break
      }
      case 'reset': {
        // Terugzetten op "nog niet gestart" nadat iemand te vroeg op start drukte. De lat hangt
        // af van wat er al vastligt: staat er niets, dan volstaat het recht om aan te tekenen;
        // staat er wél iets, dan kan enkel de federatie nog leegmaken. De regel zelf staat in
        // match-reset-policy.ts, zodat ze zonder database te testen valt.
        const impact = await matchResetImpact(payload, matchId)
        const magRechtzetten = await mayCorrectMatch(payload, user, matchId)
        const oordeel = beoordeelReset({
          magRechtzetten,
          magAantekenen: magRechtzetten || (await mayScoreMatch(payload, user, matchId)),
          isFederatie: isFederationLevel(user),
          impact,
        })
        if (!oordeel.ok) {
          return Response.json({ error: user ? oordeel.reden : 'Meld je eerst aan.' }, { status: user ? 403 : 401 })
        }
        result = await resetMatch(payload, matchId)
        await wisNaHeropenen(payload, matchId)
        break
      }
      case 'timeout':
        result = await recordTimeout(payload, matchId, Number(body.teamId), actorId)
        break
      case 'referee_stop':
        result = await recordRefereeStop(payload, matchId, actorId)
        break
      case 'freethrow':
        result = await startFreeThrow(payload, matchId, Number(body.teamId))
        break
      case 'substitute':
        result = await substitute(payload, matchId, body.side === 'away' ? 'away' : 'home', Number(body.outPlayerId), Number(body.inPlayerId), typeof body.at === 'number' ? body.at : undefined)
        break
      case 'setlineup':
        if (metTest) {
          result = await wijzigTest(payload, matchId, body)
          break
        }
        result = await setLineup(
          payload,
          matchId,
          body.side === 'away' ? 'away' : 'home',
          Array.isArray(body.playerIds) ? body.playerIds.map(Number) : [],
          typeof body.at === 'number' ? body.at : undefined,
        )
        break
      case 'setcaptain':
        result = metTest ? await wijzigTest(payload, matchId, body) : await setCaptain(payload, matchId, body.side === 'away' ? 'away' : 'home', Number(body.playerId))
        break
      // Een testspeler bijzetten of wijzigen, weghalen, en na de wedstrijd aftekenen (lib/testspelers.ts).
      case 'testspeler':
      case 'testweg':
        result = await wijzigTest(payload, matchId, body)
        break
      case 'testteken':
        result = await tekenTest(payload, matchId, body)
        break
      // ── Simpele aantekenmodus (snelscoremodus): +1/+2 zonder veldschema ──
      case 'simplestart': {
        const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true })
        const teVroeg = matchStartBlockedReason(match)
        if (teVroeg) return Response.json({ error: teVroeg }, { status: 409 })
        const nietKlaar = await startControle()
        if (nietKlaar) return nietKlaar
        result = await startSimpleMatch(payload, matchId)
        break
      }
      case 'simplegoal': {
        // Een eerste doelpunt zet een geplande wedstrijd live: dan geldt de startcontrole ook.
        const voorDoel = await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true })
        if (voorDoel.status !== 'live') {
          const teVroeg = matchStartBlockedReason(voorDoel)
          if (teVroeg) return Response.json({ error: teVroeg }, { status: 409 })
          const nietKlaar = await startControle()
          if (nietKlaar) return nietKlaar
        }
        const goalSide = body.side === 'away' ? 'away' : 'home'
        const test = metTest ? vanTestId(body.playerId) : null
        if (metTest && test?.side !== goalSide) return Response.json({ error: 'Die testspeler hoort niet bij deze ploeg.' }, { status: 400 })
        const res = await recordSimpleGoal(payload, matchId, goalSide, body.points === 2 ? 2 : 1, test ? undefined : {
          id: Number(body.playerId),
          number: body.shirtNumber !== undefined ? Number(body.shirtNumber) : undefined,
          name: typeof body.playerName === 'string' ? body.playerName : undefined,
        }, typeof body.at === 'number' ? body.at : undefined, test?.k)
        notifyGoalScored({ matchId, side: goalSide })
        result = res
        break
      }
      case 'simpleundo':
        // Zonder `side` neemt hij het jongste doelpunt weg; mét `side` enkel dat van die ploeg —
        // de ondoen-pijl op elke ploegkaart.
        result = await undoSimpleGoal(
          payload,
          matchId,
          body.side === 'home' || body.side === 'away' ? body.side : undefined,
        )
        break
      case 'simplecross':
        result = await adjustSimpleCross(payload, matchId, body.side === 'away' ? 'away' : 'home', Number(body.delta) || 1)
        break
      case 'simpletimeout':
        result = await adjustSimpleTimeout(payload, matchId, body.side === 'away' ? 'away' : 'home', Number(body.delta) || 1)
        break
      case 'simplerefstop':
        result = await adjustRefereeStop(payload, matchId, Number(body.delta) || 1)
        break
      case 'simplehalf':
        result = await advanceSimpleHalf(payload, matchId)
        break
      // Wedstrijd gedaan zonder live-notatie: een supporter geeft achteraf de eindstand door.
      case 'reportresult':
        // Achteraf enkel een eindstand doorgeven, zonder wedstrijdblad of aftekenen: in
        // supportersmodus de vrije livescore, in federatiemodus enkel voor de federatie zelf (bv.
        // een uitslag van een papieren wedstrijdblad). Anders kon een clubmedewerker de hele
        // federatieflow omzeilen.
        if (!isFederationLevel(user) && !(await isSupportersMode(payload))) {
          return Response.json({ error: 'In de federatieflow komt de uitslag uit het wedstrijdblad, niet uit een losse melding.' }, { status: 403 })
        }
        result = await reportFinalResult(payload, matchId, Number(body.home), Number(body.away))
        break
      // Eindstand van het noodblad (papier), ook op een half aangetekende wedstrijd: enkel de
      // federatie — dat is het officiële record (zie papierenUitslag).
      case 'papierenuitslag':
        if (!isFederationLevel(user)) {
          return Response.json({ error: 'Enkel de federatie kan een uitslag van papier ingeven.' }, { status: 403 })
        }
        result = await papierenUitslag(payload, matchId, Number(body.home), Number(body.away), body.vervang === true)
        break
      default:
        return Response.json({ error: `Onbekende actie: ${action}` }, { status: 400 })
    }

    await claim.vastleggen()

    // Het wedstrijdblad volgt de wedstrijd: gestart → bezig, afgelopen → af te tekenen, terug
    // gezet → wedstrijdklaar (lib/blad-status.ts). Enkel bij acties die de wedstrijdstatus raken.
    if (STATUS_ACTIES.has(action)) await volgBladStatus(payload, matchId).catch((e) => console.error('blad-status:', e))

    // Vertrouwenslaag: onthoud wie deze wedstrijd aantekent. De eerste die scoort wordt official
    // scorer; elke volgende actie houdt die claim levend (zie score-trust.ts). Fire-and-forget.
    if (actorId != null && action !== 'reset' && !action.startsWith('test')) {
      noteContribution(matchId, { id: actorId, name: String((user as { name?: unknown })?.name ?? '').trim() || 'Supporter' })
    }

    // Bewaar de response onder de opId, zodat een herverzonden actie (zie boven) niet dubbel telt.
    // Een unieke botsing (parallel al verwerkt) negeren we — de actie is dan al toegepast.
    if (opId) {
      try {
        await payload.create({
          collection: 'processed-ops',
          data: { match: matchId, opId, response: result as Record<string, unknown> },
          overrideAccess: true,
        })
      } catch {
        /* unieke index-botsing = al verwerkt; negeren */
      }
    }
    return Response.json(magTesten ? { ...(result as object), test: await testDataVan(payload, matchId) } : result)
    }))
  } catch (err) {
    const msg = (err as Error).message
    // Database-fouten (bv. een query die faalt tijdens een deploy/lock) bevatten de ruwe SQL —
    // die hoort niet in de UI. Log volledig server-side, toon de aantekenaar een korte uitleg.
    if (/Failed query|timeout|ECONNREFUSED|terminat/i.test(msg)) {
      console.error('match-action databasefout:', err)
      return Response.json(
        { error: 'Bewaren mislukt (tijdelijke databasefout) — probeer het meteen opnieuw.' },
        { status: 503 },
      )
    }
    return Response.json({ error: msg }, { status: 400 })
  }
}

/**
 * Bewaak de aantekenclaim (zie aantekenClaim in score-trust.ts): `blokkade` als iemand anders de
 * lopende wedstrijd al aantekent, anders `vastleggen` om na een gelukte actie de claim weg te
 * schrijven.
 */
async function liveClaim(
  payload: Awaited<ReturnType<typeof getPayloadClient>>,
  matchId: number,
  action: string,
  user: Awaited<ReturnType<typeof authUser>>,
): Promise<{ blokkade: string | null; vastleggen: () => Promise<void> }> {
  const niets = { blokkade: null, vastleggen: async () => {} }
  const userId = typeof user?.id === 'number' ? user.id : null
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true }).catch(() => null)
  if (!match || userId == null) return niets
  const trust = sanitizeTrust((match as { scoreTrust?: unknown }).scoreTrust)
  const besluit = aantekenClaim({
    trust,
    live: match.status === 'live',
    action,
    userId,
    federatie: isFederationLevel(user),
    vrijeWedstrijd: Boolean((match as { isDemo?: boolean }).isDemo || (match as { analyseOnly?: boolean }).analyseOnly),
  })
  if (besluit === 'blokkeer') {
    return {
      blokkade: `${trust.scorerName ?? 'Iemand anders'} tekent deze wedstrijd al aan. Er kan maar één persoon tegelijk aantekenen. Valt dat toestel uit, kies dan "Overnemen".`,
      vastleggen: async () => {},
    }
  }
  if (besluit === 'vrij') return niets
  const name = String((user as { name?: unknown })?.name ?? '').trim() || 'Aantekenaar'
  return {
    blokkade: null,
    vastleggen: async () => {
      // Enkel als de wedstrijd nu ook echt loopt (een start kan geweigerd zijn).
      const na = await payload.findByID({ collection: 'matches', id: matchId, depth: 0, overrideAccess: true }).catch(() => null)
      if (na?.status !== 'live') return
      const huidig = sanitizeTrust((na as { scoreTrust?: unknown }).scoreTrust)
      await writeMatchTrust(payload, matchId, claimScorer(huidig, { id: userId, name, trust: await userTrustScore(payload, userId) }))
    },
  }
}
