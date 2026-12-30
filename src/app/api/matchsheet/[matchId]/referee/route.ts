import type { Payload } from 'payload'

import { hasRole, isFederationLevel, userOfficialId } from '@/lib/access'
import { refereeMayHandleMatch, type AuthedUser } from '@/lib/api-auth'
import { bevestigIdentiteit } from '@/lib/blad-speler'
import { volgBladStatus } from '@/lib/blad-status'
import { KEURING_ITEMS } from '@/lib/keuring'
import { clubStaf, meld } from '@/lib/meldingen'
import { countLineup, SELECTIE_MIN } from '@/lib/match-readiness'
import { buildRoster, getOrCreateMatchSheet } from '@/lib/matchsheet-data'
import type { MatchSheetStatus } from '@/lib/matchsheet-workflow'
import { getPayloadClient } from '@/lib/payload-client'
import { matchPersonalCode, verifyCredential } from '@/lib/referee-credentials'
import { forfaitScore } from '@/lib/standings'
import { blokNoteren, type BladBlok } from '@/lib/voorbehoud'
import { zetForfait } from '@/lib/forfait'

/** De spelers op een opstelling, en of ze hun identiteitsbewijs toonden. */
const spelersVan = (v: unknown): { id: number; getoond: boolean }[] =>
  (Array.isArray(v) ? v : []).flatMap((r) => {
    const { player: p, ibGecontroleerd } = r as { player?: unknown; ibGecontroleerd?: boolean }
    return p == null ? [] : [{ id: Number(typeof p === 'object' ? (p as { id: number }).id : p), getoond: Boolean(ibGecontroleerd) }]
  })

const relId = (rel: unknown): number | string | null =>
  rel == null ? null : typeof rel === 'object' ? (rel as { id: number | string }).id : (rel as number | string)

type ReleaseResult = { ok: true; naam: string | null; via: string } | { ok: false; error: string }

// Lost de identiteit van de vrijgevende scheidsrechter op uit een gescande QR of ingetikte code.
// Toegelaten zijn enkel de toegewezen of backup-SR van deze wedstrijd; bij geen toewijzing geldt
// elke geldige persoonlijke QR (backwards compatible). De per-wedstrijdcode blijft als backup.
async function resolveRelease(
  payload: Payload,
  sheet: { vrijgaveCode?: unknown; assignedReferee?: unknown; backupReferee?: unknown },
  input: { qr?: string; code?: string; naam?: string | null },
): Promise<ReleaseResult> {
  const secret = process.env.PAYLOAD_SECRET || ''
  const code = (input.code ?? '').trim()

  // Backup: de geheime per-wedstrijdcode die de federatie aan de SR bezorgt.
  if (code && sheet.vrijgaveCode && code === String(sheet.vrijgaveCode)) {
    return { ok: true, naam: input.naam ?? null, via: 'wedstrijdcode' }
  }

  const allowed = [relId(sheet.assignedReferee), relId(sheet.backupReferee)].filter(
    (x): x is number | string => x != null,
  )
  const officialName = async (officialId: number | string): Promise<string | null> => {
    if (allowed.length && !allowed.some((id) => String(id) === String(officialId))) return null
    const off = await payload.findByID({ collection: 'officials', id: officialId, depth: 0 }).catch(() => null)
    return (off?.name as string | undefined) ?? null
  }

  // Persoonlijke QR of tijdelijke delegatie-QR (ook geaccepteerd als ze in het codeveld geplakt wordt).
  for (const raw of [input.qr, code]) {
    if (!raw) continue
    const cred = verifyCredential(secret, raw)
    if (!cred) continue
    if (cred.kind === 'delegation' && cred.expired) {
      return { ok: false, error: 'De tijdelijke code is vervallen.' }
    }
    const name = await officialName(cred.officialId)
    if (name == null) {
      return { ok: false, error: 'Deze QR hoort niet bij de (toegewezen) scheidsrechter van deze wedstrijd.' }
    }
    return { ok: true, naam: cred.kind === 'delegation' ? `${name} (vervanging)` : name, via: cred.kind }
  }

  // Ingetikte korte persoonlijke code van de toegewezen/backup-SR.
  if (code) {
    const matched = matchPersonalCode(secret, code, allowed)
    if (matched) {
      const name = await officialName(matched)
      if (name != null) return { ok: true, naam: name, via: 'persoonlijke-code' }
    }
  }

  return { ok: false, error: 'Geen geldige QR of code.' }
}

/** De ingelogde gebruiker is zelf de (backup-)scheidsrechter van deze wedstrijd. */
async function eigenVrijgave(payload: Awaited<ReturnType<typeof getPayloadClient>>, sheet: Parameters<typeof resolveRelease>[1], user: unknown): Promise<ReleaseResult | null> {
  const official = userOfficialId(user)
  if (official == null || !hasRole(user, 'scheidsrechter') || ![relId(sheet.assignedReferee), relId(sheet.backupReferee)].some((x) => x != null && String(x) === String(official))) return null
  const off = await payload.findByID({ collection: 'officials', id: official, depth: 0, disableErrors: true })
  return off ? { ok: true, naam: String(off.name ?? ''), via: 'login' } : null
}

// Scheidsrechter-/federatie-acties op het blad: statusovergang en materiële keuring.
export async function POST(req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params
  let body: {
    action?: string
    to?: string
    side?: string
    playerId?: number
    ok?: boolean
    alle?: boolean
    keuring?: Record<string, string>
    bevestigd?: boolean
    officials?: Record<string, string>
    refereeKm?: number
    forfait?: Record<string, unknown>
    uitslag?: string
    akkoord?: boolean
    naam?: string
    code?: string
    qr?: string
  }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Ongeldige JSON' }, { status: 400 })
  }

  try {
    const payload = await getPayloadClient()
    const { user } = await payload.auth({ headers: req.headers })
    if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })

    // De scheidsrechter van DEZE wedstrijd (toegewezen of backup; zonder toewijzing elke
    // scheidsrechter) — niet zomaar elk scheidsrechtersaccount bij elke wedstrijd.
    const referee =
      isFederationLevel(user) || (hasRole(user, 'scheidsrechter') && (await refereeMayHandleMatch(payload, user as unknown as AuthedUser, matchId)))
    // Vrijgeven mag óók vanaf het aantekenscherm (scorekeeper-tablet): de gescande QR/code van
    // de scheidsrechter ís de toestemming. Alle andere acties blijven SR/federatie-only.
    if (body.action !== 'wedstrijdstart' && body.action !== 'wedstrijdeinde' && !referee) {
      return Response.json({ error: 'Enkel scheidsrechter/federatie.' }, { status: 403 })
    }

    const sheet = await getOrCreateMatchSheet(payload, matchId)

    if (body.action === 'status') {
      const to = body.to as MatchSheetStatus
      // De status-machine + override-log worden afgedwongen in de collection-hook.
      const updated = await payload.update({
        collection: 'matchsheets',
        id: sheet.id,
        data: { status: to },
        user,
        overrideAccess: false,
      })
      return Response.json({ ok: true, status: updated.status })
    }

    if (body.action === 'controle') {
      // De speler toonde zijn paspoort of een ander bewijs van identiteit: één tik per speler, of iedereen tegelijk.
      const r = await bevestigIdentiteit(payload, Number(matchId), body.side === 'away' ? 'away' : 'home', body.alle === true ? 'alle' : Number(body.playerId), body.ok !== false)
      return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
    }

    if (body.action === 'keuring') {
      // `bevestigd`: undefined laat de bevestiging ongemoeid; true vergrendelt, false ontgrendelt.
      const updated = await payload.update({
        collection: 'matchsheets',
        id: sheet.id,
        data: {
          keuring: body.keuring ?? {},
          ...(typeof body.bevestigd === 'boolean' ? { keuringBevestigd: body.bevestigd } : {}),
        },
        user,
        overrideAccess: false,
      })
      // Bevestigd met een of meer punten NIET OK: de thuisclub (die het terrein inricht) en de
      // federatie horen het meteen — het staat ook op het blad. Wat er volgt (een boete), beslist de
      // federatie volgens haar boetelijst.
      if (body.bevestigd === true) {
        const nietOk = KEURING_ITEMS.filter((k) => (updated.keuring as Record<string, string> | undefined)?.[k.name] === 'niet_ok').map((k) => k.label)
        if (nietOk.length) await meldKeuringNietOk(payload, matchId, nietOk)
      }
      return Response.json({ ok: true, keuring: updated.keuring, bevestigd: Boolean(updated.keuringBevestigd) })
    }

    // Voorbehoud en uitsluiting (RCVK items 25, 27): noteren of een verkeerde regel schrappen, zolang
    // de scheidsrechter nog niet aftekende (lib/voorbehoud.ts).
    if (body.action === 'voorbehoud' || body.action === 'uitsluiting' || body.action === 'voorbehoud-schrappen' || body.action === 'uitsluiting-schrappen') {
      const soort: BladBlok = String(body.action).startsWith('voorbehoud') ? 'voorbehoud' : 'uitsluiting'
      const r = await blokNoteren(payload, sheet, soort, body as Record<string, unknown>, String(body.action).endsWith('-schrappen'))
      return r.ok ? Response.json({ ok: true, rijen: r.rijen }) : Response.json({ error: r.error }, { status: r.status })
    }

    // "Zie scheidsrechtersrapport" (RCVK item 27) voor een andere onregelmatigheid; zelfde slot als
    // voorbehoud en uitsluiting: vóór de handtekening van de scheidsrechter.
    if (body.action === 'rapport-volgt') {
      if (sheet.status === 'ingediend' || (sheet.scheidsrechter as { akkoord?: boolean } | undefined)?.akkoord) {
        return Response.json({ error: 'De scheidsrechter tekende al af: daarna verandert er niets meer aan het blad (item 37).' }, { status: 409 })
      }
      const updated = await payload.update({ collection: 'matchsheets', id: sheet.id, data: { rapportVolgt: (body as { aan?: unknown }).aan === true }, overrideAccess: true })
      return Response.json({ ok: true, rapportVolgt: Boolean(updated.rapportVolgt) })
    }

    if (body.action === 'forfait') {
      // Forfait-uitslag van de wedstrijd: de niet-forfaiterende ploeg wint met 30–0 (dubbel: 0–0).
      // De score wordt meteen op de wedstrijd gezet zodat ze overal (live, rangschikking) klopt.
      const uitslag = (['geen', 'thuis', 'uit', 'dubbel'] as const).find((u) => u === body.uitslag) ?? 'geen'
      const vorig = (sheet.forfait ?? {}) as { uitslag?: string; gemeldOp?: string | null; moment?: string | null }
      if (uitslag === 'geen' && (vorig.uitslag ?? 'geen') === 'geen') {
        return Response.json({ ok: true, uitslag, score: null, status: sheet.status })
      }
      // Een forfait dat de club vooraf meldde, houdt zijn moment (tijdig/laat); vastgesteld ter plaatse
      // telt als "ter plaatse" (RCVK item 34: het moment bepaalt de boete). Terugdraaien wist het ook.
      const moment = uitslag === 'geen' ? null : vorig.gemeldOp ? (vorig.moment ?? null) : 'ter_plaatse'
      await zetForfait(payload, Number(matchId), sheet.id, uitslag, uitslag === 'geen' ? { moment: null, gemeldOp: null, gemeldDoor: null } : { moment })
      const score = forfaitScore(uitslag)
      const status = (await payload.find({ collection: 'matchsheets', where: { match: { equals: Number(matchId) } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]?.status ?? null
      return Response.json({ ok: true, uitslag, score, status })
    }

    if (body.action === 'officials') {
      const updated = await payload.update({
        collection: 'matchsheets',
        id: sheet.id,
        data: { officials: body.officials ?? {} },
        user,
        overrideAccess: false,
      })
      return Response.json({ ok: true, officials: updated.officials })
    }

    if (body.action === 'wedstrijdstart') {
      // Akkoord van de scheidsrechter dat de wedstrijd mag starten (controle vooraf).
      const akkoord = Boolean(body.akkoord)
      let naam: string | null = body.naam ?? null

      if (akkoord) {
        // Vrijgeven = de wedstrijd mag starten. Dat kan pas als er iets te controleren viel: beide
        // opstellingen (min. 3 spelers, reglement §4) en een bevestigde materiële keuring. Ook voor de federatie:
        // die kan bij de start nog bewust overslaan (allowUnready), maar een akkoord blijft een akkoord.
        const tekort: string[] = []
        if (countLineup(sheet.homeLineup) < SELECTIE_MIN) tekort.push('opstelling thuis')
        if (countLineup(sheet.awayLineup) < SELECTIE_MIN) tekort.push('opstelling uit')
        if (!sheet.keuringBevestigd) tekort.push('materiële keuring bevestigen')
        // Elke speler toonde vóór de wedstrijd zijn identiteitsbewijs.
        const zonderBewijs = [...spelersVan(sheet.homeLineup), ...spelersVan(sheet.awayLineup)].filter((r) => !r.getoond).length
        if (zonderBewijs) tekort.push(`identiteit van ${zonderBewijs} speler${zonderBewijs === 1 ? '' : 's'}`)
        // Wie niet mag spelen, geraakt niet op de lijst. Maar er kan sindsdien iets veranderd zijn (een schorsing, een
        // vergunning die verviel): daarom kijkt het systeem hier iedereen nog eens na.
        for (const side of ['home', 'away'] as const) {
          const roster = await buildRoster(payload, matchId, side)
          const geblokkeerd = new Map((roster?.players ?? []).filter((p) => p.selectability.level === 'block').map((p) => [p.id, p]))
          for (const { id } of spelersVan(side === 'home' ? sheet.homeLineup : sheet.awayLineup)) {
            const p = geblokkeerd.get(id)
            if (p) tekort.push(`${p.name} mag niet spelen (${p.selectability.reasons.join(' ')})`)
          }
        }
        if (tekort.length) return Response.json({ error: `Nog niet vrij te geven: ${tekort.join(', ')}.` }, { status: 409 })
        const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
        if (m?.status === 'finished') return Response.json({ error: 'De wedstrijd is al afgelopen.' }, { status: 409 })
      }

      if (akkoord && !isFederationLevel(user)) {
        // De scheidsrechter bewijst zijn aanwezigheid: scan zijn persoonlijke QR (of die van
        // een tijdelijke 'ziek'-delegatie), of voer een code in als backup. Federatie/admin kan
        // altijd zonder. De QR/code bepaalt zelf wie tekent (en moet de toegewezen SR zijn). Op zijn eigen toestel is hij al
        // ingelogd als de scheidsrechter van deze wedstrijd: dan is zijn login het bewijs.
        const zelf = !body.qr && !body.code ? await eigenVrijgave(payload, sheet, user) : null
        const result = zelf ?? (await resolveRelease(payload, sheet, { qr: body.qr, code: body.code, naam }))
        if (!result.ok) return Response.json({ error: result.error }, { status: 403 })
        naam = result.naam ?? naam
      } else if (!akkoord && !referee) {
        // Akkoord intrekken kan enkel een scheidsrechter/federatie.
        return Response.json({ error: 'Enkel scheidsrechter/federatie.' }, { status: 403 })
      } else if (!akkoord) {
        const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
        if (m && m.status !== 'scheduled') {
          return Response.json({ error: 'De wedstrijd is al gestart; het akkoord intrekken kan niet meer.' }, { status: 409 })
        }
      }

      const updated = await payload.update({
        collection: 'matchsheets',
        id: sheet.id,
        data: {
          wedstrijdstart: {
            akkoord,
            naam,
            tijdstip: akkoord ? new Date().toISOString() : null,
          },
        },
        user,
        overrideAccess: false,
      })
      // Vrijgegeven → het blad staat op "wedstrijdklaar" (en terug op concept bij intrekken).
      const status = await volgBladStatus(payload, matchId)
      return Response.json({ ok: true, wedstrijdstart: updated.wedstrijdstart, naam, status })
    }

    if (body.action === 'wedstrijdeinde') {
      // Scheidsrechter bekrachtigt de officiële eindstand (los van het start-akkoord). Zelfde
      // bewijs van aanwezigheid als wedstrijdstart: QR/persoonlijke code (federatie/admin zonder).
      const akkoord = Boolean(body.akkoord)
      let naam: string | null = body.naam ?? null

      if (akkoord && !isFederationLevel(user)) {
        const result = await resolveRelease(payload, sheet, { qr: body.qr, code: body.code, naam })
        if (!result.ok) return Response.json({ error: result.error }, { status: 403 })
        naam = result.naam ?? naam
      } else if (!akkoord && !referee) {
        return Response.json({ error: 'Enkel scheidsrechter/federatie.' }, { status: 403 })
      }

      const updated = await payload.update({
        collection: 'matchsheets',
        id: sheet.id,
        data: {
          wedstrijdeinde: {
            akkoord,
            naam,
            tijdstip: akkoord ? new Date().toISOString() : null,
          },
        },
        user,
        overrideAccess: false,
      })
      return Response.json({ ok: true, wedstrijdeinde: updated.wedstrijdeinde, naam })
    }

    if (body.action === 'vergoeding') {
      // De forfait-UITSLAG hoort bij de 'forfait'-actie (die ook de score zet) — hier enkel
      // de onkosten-velden, zodat dit formulier de uitslag niet stilletjes overschrijft.
      const onkosten = { ...((body.forfait ?? {}) as Record<string, unknown>) }
      delete onkosten.uitslag
      const updated = await payload.update({
        collection: 'matchsheets',
        id: sheet.id,
        data: { refereeKm: body.refereeKm ?? null, forfait: onkosten },
        user,
        overrideAccess: false,
      })
      return Response.json({ ok: true, refereeKm: updated.refereeKm, forfait: updated.forfait })
    }

    return Response.json({ error: `Onbekende actie: ${body.action}` }, { status: 400 })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}

/** Keuring met NIET OK: melding aan de thuisclub en de federatie. */
async function meldKeuringNietOk(payload: Payload, matchId: string, nietOk: string[]) {
  const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, overrideAccess: true }).catch(() => null)
  if (!m) return
  const thuis = m.homeTeam && typeof m.homeTeam === 'object' ? (m.homeTeam as { club?: unknown; name?: string }) : null
  const club = thuis?.club && typeof thuis.club === 'object' ? Number((thuis.club as { id: number }).id) : (thuis?.club as number | null) ?? null
  const fed = await payload.find({ collection: 'users', where: { roles: { contains: 'federatie' } }, depth: 0, limit: 25, overrideAccess: true })
  await meld(payload, [...(await clubStaf(payload, club, 'wedstrijden')), ...fed.docs.map((u) => Number(u.id))], {
    titel: `⚠️ Keuring niet in orde: ${String(m.title ?? '')}`,
    tekst: `Niet in orde volgens de scheidsrechter: ${nietOk.join(', ')}.`,
    url: `/scheidsrechter/${matchId}`,
  })
}
