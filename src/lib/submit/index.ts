// Orchestratie van het indienen van een wedstrijdblad (WEDSTRIJDBLAD-PROMPT §workflow ingediend):
// valideer handtekeningen → genereer PDF → mail naar beide clubs → upload naar federatie (adapter)
// → zet status definitief op 'ingediend' (onwijzigbaar, Item 37).

import { regelReeks } from '../beker'
import type { Payload } from 'payload'

import type { User } from '@/payload-types'
import { deelnameOmTeBewaren, metDeelname, wieSpeelde } from '../deelname'
import { buildMatchSheet } from '../match-engine'
import { KEURING_ITEMS } from '../keuring'
import { MATCHSHEET_STATUS_OPTIONS } from '../matchsheet-workflow'
import { OFFICIAL_FUNCTIE_KEYS, OFFICIAL_LABELS, validateOfficials } from '../officials-rules'
import type { Reeks } from '../reeksen'
import { federationUpload } from './federation'
import { mailMatchSheet } from './mail'
import { generateMatchSheetPdf, type MatchSheetPdfData, type PdfLineupRow } from './pdf'
import { formatDateTimeBE } from '../datetime'
import { SYSTEEM_STATUS } from '../blad-status'
import { accountsVanSpeler, clubStaf, federatieAccounts, meld } from '../meldingen'
import { aanleidingenVanBlad } from '../sr-rapport'
import { tuchtOpenen } from '../tucht-server'
import { voorbehoudenOpenen } from '../voorbehoud'

const idVan = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

/**
 * Wie het ingediende blad krijgt buiten de clubstaf en de federatie: de accounts van de scheidsrechters
 * (toegewezen, backup, wie effectief floot), van beide kapiteins (en hun ouders) en van de coaches en
 * trainers van beide ploegen.
 */
async function bladOntvangers(payload: Payload, sheet: Record<string, unknown>, match: Record<string, unknown> | null): Promise<number[]> {
  const officials = [sheet.assignedReferee, sheet.backupReferee, sheet.geflotenDoor].map(idVan).filter((x): x is number => x != null)
  const refs = officials.length
    ? (await payload.find({ collection: 'users', where: { official: { in: officials } }, depth: 0, limit: 10, overrideAccess: true })).docs.map((u) => Number(u.id))
    : []
  const kapiteins = (await Promise.all([match?.homeCaptain, match?.awayCaptain].map(idVan).filter((x): x is number => x != null).map((p) => accountsVanSpeler(payload, p)))).flat()
  const ploegen = [match?.homeTeam, match?.awayTeam].map(idVan).filter((x): x is number => x != null)
  const coaches = ploegen.length
    ? (
        await payload.find({
          collection: 'users',
          where: { and: [{ functieTeams: { in: ploegen } }, { or: [{ clubFuncties: { contains: 'coach' } }, { clubFuncties: { contains: 'trainer' } }] }] },
          depth: 0,
          limit: 50,
          overrideAccess: true,
        })
      ).docs.map((u) => Number(u.id))
    : []
  return [...refs, ...kapiteins, ...coaches]
}

export type SubmitResult = {
  ok: boolean
  error?: string
  status?: string
  mail?: { sent: boolean; reason?: string }
  federation?: { uploaded: boolean; reason?: string }
}

const sigOf = (group: unknown) => {
  const g = (group ?? {}) as { naam?: string; akkoord?: boolean; tijdstip?: string; handtekening?: string }
  return { naam: g.naam, akkoord: Boolean(g.akkoord), tijdstip: g.tijdstip, handtekening: g.handtekening }
}

// Datumstring leesbaar maken (nl-BE); ongeldige/lege waarde valt terug op de ruwe input.
const fmtDate = (v?: string): string | undefined => {
  if (!v) return undefined
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? v : formatDateTimeBE(d)
}

const relId = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

const lineupRows = (rows: unknown, kapitein: number | null = null): PdfLineupRow[] =>
  ((rows ?? []) as { rugnummer?: number; player?: { id?: number; name?: string } | number; deelgenomen?: boolean }[]).map(
    (r) => ({
      rugnummer: r.rugnummer,
      name: typeof r.player === 'object' ? (r.player?.name ?? '—') : `#${r.player}`,
      deelgenomen: r.deelgenomen,
      kapitein: kapitein != null && relId(r.player) === kapitein,
    }),
  )

// Een handtekening voor de PDF: het tijdstip leesbaar (nl-BE) in plaats van de ruwe ISO-datum.
const sigVoorPdf = (group: unknown) => {
  const s = sigOf(group)
  return { ...s, tijdstip: fmtDate(s.tijdstip) }
}

const STATUS_LABEL: Record<string, string> = Object.fromEntries(MATCHSHEET_STATUS_OPTIONS.map((o) => [o.value, o.label]))

/**
 * Bouwt de PDF-data voor een wedstrijdblad uit de huidige (bij 'ingediend': bevroren) gegevens.
 * Gedeeld door submitMatchSheet én de her-export-route, zodat een afgewerkt blad altijd opnieuw
 * gegenereerd kan worden voor het archief (AUDIT §5).
 */
export async function buildMatchSheetPdfData(
  payload: Payload,
  matchId: number | string,
): Promise<MatchSheetPdfData | null> {
  const found = await payload.find({ collection: 'matchsheets', where: { match: { equals: matchId } }, depth: 2, limit: 1 })
  const sheet = found.docs[0]
  const built = await buildMatchSheet(payload, Number(matchId)).catch(() => null)
  if (!built) return null
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 2 }).catch(() => null)
  const reeks = match?.reeks as Reeks | undefined
  const officials = ((sheet?.officials ?? {}) as Record<string, string>) || {}
  const keuring = (sheet?.keuring ?? {}) as Record<string, string>
  const refSig = sigVoorPdf(sheet?.scheidsrechter)
  const homeClub = match?.homeTeam && typeof match.homeTeam === 'object' ? (match.homeTeam as { club?: unknown }).club : null
  const terrein = homeClub && typeof homeClub === 'object' ? String((homeClub as { accommodatie?: unknown; name?: unknown }).accommodatie || (homeClub as { name?: unknown }).name || '') : ''
  const status = String(sheet?.status ?? 'concept')
  // Forfait: wie niet opdaagde, tekent niet (er was niemand) — dat staat zo op het blad.
  const ff = String((sheet?.forfait as { uitslag?: string } | undefined)?.uitslag ?? 'geen')
  const forfait =
    ff === 'thuis' ? `${built.teams.home.name} niet opgedaagd` : ff === 'uit' ? `${built.teams.away.name} niet opgedaagd` : ff === 'dubbel' ? 'beide ploegen niet opgedaagd' : undefined
  const nvt = (afwezig: boolean) => (afwezig ? { nvt: 'Niet van toepassing (forfait)' } : {})
  const aangeduid = sheet?.assignedReferee && typeof sheet.assignedReferee === 'object' ? String((sheet.assignedReferee as { name?: unknown }).name ?? '') : ''
  // Vóór het indienen is wie speelde nog afgeleid; het afgedrukte blad toont het al.
  const speelde = ff === 'geen' && status !== 'ingediend' ? await wieSpeelde(payload, matchId, sheet) : null
  const eind = (sheet?.wedstrijdeinde ?? {}) as { akkoord?: boolean; naam?: string; tijdstip?: string }
  return {
    titel: String(sheet?.titel ?? built.match.title ?? `Wedstrijd ${matchId}`),
    datum: formatDateTimeBE(new Date(built.match.date)),
    categorie: built.match.category ?? '',
    reeks: reeks ?? undefined,
    terrein: terrein || undefined,
    wedstrijdNr: String(matchId),
    status: { label: STATUS_LABEL[status] ?? status, op: status === 'ingediend' ? fmtDate((sheet as { ingediendOp?: string } | undefined)?.ingediendOp ?? String(sheet?.updatedAt ?? '')) : undefined },
    scheidsrechter: refSig.naam || aangeduid || undefined,
    forfait,
    score: built.totals,
    eindscoreBevestiging: { akkoord: Boolean(eind.akkoord), naam: eind.naam || undefined, tijdstip: fmtDate(eind.tijdstip) },
    halfScores: built.halfScores,
    crosses: built.crosses,
    timeouts: built.timeouts,
    goals: built.goals.map((g) => ({ half: g.half, gameClock: g.gameClock, side: g.side, shirtNumber: g.shirtNumber, playerName: g.playerName, points: g.points, type: g.type })),
    substitutions: built.substitutions.map((s) => ({ half: s.half, gameClock: s.gameClock, side: s.side, wissel: s.wissel })),
    homeTeam: built.teams.home.name,
    awayTeam: built.teams.away.name,
    homeLineup: lineupRows(speelde ? metDeelname(sheet?.homeLineup, speelde.home) : sheet?.homeLineup, relId(match?.homeCaptain)),
    awayLineup: lineupRows(speelde ? metDeelname(sheet?.awayLineup, speelde.away) : sheet?.awayLineup, relId(match?.awayCaptain)),
    officials: OFFICIAL_FUNCTIE_KEYS.map((key) => ({ label: OFFICIAL_LABELS[key], naam: officials[key] ?? '' })),
    keuring: KEURING_ITEMS.map((k) => ({ label: k.label, waarde: keuring[k.name] ?? 'ok' })),
    uitsluitingen: ((sheet?.uitsluitingen ?? []) as { naam?: string; reden?: string }[]).map((u) => `${u.naam ?? '—'} — ${u.reden ?? ''}`),
    voorbehoud: ((sheet?.voorbehoud ?? []) as { naam?: string; reden?: string }[]).map((v) => `${v.naam ?? '—'} — ${v.reden ?? ''}`),
    zieRapport: sheet ? aanleidingenVanBlad(sheet as unknown as Parameters<typeof aanleidingenVanBlad>[0]).length > 0 : false,
    opmerkingen: (sheet?.opmerkingen as string) ?? undefined,
    handtekeningen: [
      { label: 'Kapitein thuis', sig: { ...sigVoorPdf(sheet?.kapiteinThuis), ...nvt(ff === 'thuis' || ff === 'dubbel') } },
      { label: 'Kapitein uit', sig: { ...sigVoorPdf(sheet?.kapiteinUit), ...nvt(ff === 'uit' || ff === 'dubbel') } },
      { label: 'Scheidsrechter', sig: { ...refSig, naam: refSig.naam || aangeduid || undefined } },
    ],
  }
}

/** Genereert (regenereert) de wedstrijdblad-PDF op aanvraag — voor archief/her-export. */
export async function renderMatchSheetPdf(payload: Payload, matchId: number | string, metOpmerkingen: boolean): Promise<Uint8Array | null> {
  const data = await buildMatchSheetPdfData(payload, matchId)
  if (!data) return null
  return generateMatchSheetPdf(metOpmerkingen ? data : { ...data, opmerkingen: undefined })
}

/** Het noodblad (verder op papier als het toestel uitvalt), vooraf ingevuld met de huidige stand. */
export async function renderNoodbladPdf(payload: Payload, matchId: number | string): Promise<Uint8Array | null> {
  const data = await buildMatchSheetPdfData(payload, matchId)
  if (!data) return null
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
  const { generateNoodbladPdf } = await import('./pdf-noodblad')
  return generateNoodbladPdf(data, { half: match?.currentHalf ?? 1, status: String(match?.status ?? 'scheduled') })
}

export async function submitMatchSheet(
  payload: Payload,
  matchId: number | string,
  user: User,
  /** Automatisch na de laatste handtekening (sign-route): dan dient het systeem in, niet de gebruiker. */
  opts: { automatisch?: boolean } = {},
): Promise<SubmitResult> {
  const found = await payload.find({
    collection: 'matchsheets',
    where: { match: { equals: matchId } },
    depth: 2,
    limit: 1,
  })
  const sheet = found.docs[0]
  if (!sheet) return { ok: false, error: 'Geen wedstrijdblad gevonden.' }
  if (sheet.status === 'ingediend') return { ok: false, error: 'Al ingediend (Item 37).' }

  // Pas na het eindsignaal (of een forfait) valt er iets in te dienen.
  const matchDoc = await payload.findByID({ collection: 'matches', id: matchId, depth: 0 }).catch(() => null)
  const forfaitUitslag = (sheet.forfait as { uitslag?: string } | undefined)?.uitslag ?? 'geen'
  const forfait = forfaitUitslag !== 'geen'
  if (matchDoc?.status !== 'finished' && !forfait) {
    return { ok: false, error: 'De wedstrijd is nog niet afgelopen.' }
  }

  // De kapiteins van de ploegen die er waren, én de scheidsrechter, moeten aftekenen. Bij forfait
  // tekent de afwezige ploeg niet (er is niemand); bij dubbel forfait enkel de scheidsrechter.
  const kapThuis = sigOf(sheet.kapiteinThuis)
  const kapUit = sigOf(sheet.kapiteinUit)
  const thuisAanwezig = forfaitUitslag !== 'thuis' && forfaitUitslag !== 'dubbel'
  const uitAanwezig = forfaitUitslag !== 'uit' && forfaitUitslag !== 'dubbel'
  if ((thuisAanwezig && !kapThuis.akkoord) || (uitAanwezig && !kapUit.akkoord)) {
    return { ok: false, error: forfait ? 'De kapitein van de aanwezige ploeg moet eerst aftekenen.' : 'Beide kapiteins moeten eerst aftekenen.' }
  }
  if (!sigOf(sheet.scheidsrechter).akkoord) {
    return { ok: false, error: 'De scheidsrechter moet eerst aftekenen.' }
  }

  // Wie speelde (O-markering) telt voor het vastspelen en het referendum. Dat volgt uit het veld en de wissels; enkel na
  // een wedstrijd op papier moet de scheidsrechter het nog aanduiden (lib/deelname.ts).
  const speelde = forfait ? null : await wieSpeelde(payload, matchId, sheet)
  if (speelde && !speelde.bekend) return { ok: false, error: 'Duid eerst aan wie er speelde.' }

  // Score uit de live-scoring. NIET stil doorgaan bij een fout: een ingediend (onwijzigbaar)
  // blad met een blanco score is erger dan een geblokkeerde inzending.
  const built = await buildMatchSheet(payload, Number(matchId)).catch(() => null)
  if (!built) {
    return { ok: false, error: 'Kon de score niet opbouwen — inzenden geblokkeerd om een blanco blad te vermijden.' }
  }

  // Clubs (voor mail) ophalen via de match → teams → clubs.
  const match = await payload.findByID({ collection: 'matches', id: matchId, depth: 2 }).catch(() => null)

  // Officials-functies valideren tegen de reeks-vereisten (Wedstrijdblad_invullen.pdf):
  // verplichte functies aanwezig + volledige naam/voornaam + coach ≠ grensrechter.
  const officials = (sheet.officials ?? {}) as Record<string, string>
  // Beker: de vereisten van zijn leeftijdsgroep (lib/beker.ts).
  const reeks = match?.reeks ? regelReeks(match) : undefined
  if (reeks) {
    const check = validateOfficials(reeks, officials)
    if (!check.ok) {
      return { ok: false, error: `Officials onvolledig: ${check.errors.join(' ')}` }
    }
  }
  const clubEmail = (team: unknown): string | null => {
    const t = team as { club?: { email?: string } } | null
    return t?.club?.email ?? null
  }
  const recipients = [clubEmail(match?.homeTeam), clubEmail(match?.awayTeam)].filter(
    (e): e is string => Boolean(e),
  )

  // Eén bron van waarheid voor de PDF-inhoud: dezelfde builder als de her-export-route,
  // zodat het ingediende blad en een latere her-export gegarandeerd identiek opgebouwd zijn.
  const pdfData = await buildMatchSheetPdfData(payload, matchId)
  if (!pdfData) {
    return { ok: false, error: 'Kon het wedstrijdblad niet opbouwen — inzenden geblokkeerd.' }
  }

  const pdf = await generateMatchSheetPdf(pdfData)
  const filename = `wedstrijdblad-${matchId}.pdf`

  // Bevroren PDF-snapshot opslaan in de media-collectie (archief). Optioneel: faalt de opslag
  // (bv. geen schrijfbare media-map), dan blijft de her-export-route regenereren uit de data.
  let pdfMediaId: number | undefined
  try {
    const media = await payload.create({
      collection: 'media',
      file: { data: Buffer.from(pdf), mimetype: 'application/pdf', name: filename, size: pdf.length },
      data: { alt: `Wedstrijdblad ${pdfData.titel}` },
      overrideAccess: true,
    })
    pdfMediaId = media.id as number
  } catch {
    /* opslag optioneel — her-export regenereert sowieso */
  }

  const mail = await mailMatchSheet({
    to: recipients,
    subject: `Wedstrijdblad — ${pdfData.titel}`,
    html: `<p>In bijlage het officiële wedstrijdblad van <strong>${pdfData.titel}</strong>.</p>`,
    pdf,
    filename,
  })

  const federation = await federationUpload({ matchId, data: pdfData })

  // Pas als laatste stap: definitief op 'ingediend' (daarna onwijzigbaar). Automatisch (na de
  // laatste handtekening, door wie die ook zette) is een systeemovergang: alle controles hierboven
  // zijn dan al gebeurd, enkel de rol van de laatste ondertekenaar telt niet.
  const updated = await payload.update({
    collection: 'matchsheets',
    id: sheet.id,
    data: { status: 'ingediend', ...(speelde ? { homeLineup: deelnameOmTeBewaren(sheet.homeLineup, speelde.home), awayLineup: deelnameOmTeBewaren(sheet.awayLineup, speelde.away) } : {}), ...(pdfMediaId ? { pdf: pdfMediaId } : {}) },
    ...(opts.automatisch ? { overrideAccess: true, context: { [SYSTEEM_STATUS]: true } } : { user, overrideAccess: false }),
  })

  // Iedereen die het blad moet hebben, krijgt het meteen: de staf van beide clubs en de federatie,
  // in hun meldingen (en push), met de link naar het blad en de PDF. Ook zonder mailserver.
  const clubIdVan = (team: unknown) => {
    const c = (team as { club?: unknown } | null)?.club
    return c && typeof c === 'object' ? Number((c as { id?: unknown }).id) : c == null ? null : Number(c)
  }
  // Op papier kreeg de bezoekende kapitein een exemplaar, hield de thuisploeg er een en nam de
  // scheidsrechter het blad voor de federatie mee (RCVK item 23). Digitaal krijgt iedereen die
  // tekende of verantwoordelijk is het meteen: de staf van beide clubs, de federatie, de
  // scheidsrechter(s), beide kapiteins (en hun ouders bij de jeugd) en de coaches van beide ploegen.
  const ontvangers = [
    ...(await clubStaf(payload, clubIdVan(match?.homeTeam), 'wedstrijden')),
    ...(await clubStaf(payload, clubIdVan(match?.awayTeam), 'wedstrijden')),
    ...(await federatieAccounts(payload)),
    ...(await bladOntvangers(payload, sheet as unknown as Record<string, unknown>, match as unknown as Record<string, unknown> | null)),
  ]
  await meld(payload, ontvangers, {
    titel: `📄 Wedstrijdblad ingediend: ${pdfData.homeTeam} ${pdfData.score?.home ?? ''}–${pdfData.score?.away ?? ''} ${pdfData.awayTeam}`.replace(/ –/, ' –'),
    tekst: 'Afgetekend door beide kapiteins en de scheidsrechter. Het blad en de PDF staan bij de wedstrijdbladen.',
    url: `/aftekenen/${matchId}`,
  }).catch(() => 0)

  // Elk voorbehoud op het blad wordt een dossier dat de club binnen 5 werkdagen bekrachtigt (item 25).
  await voorbehoudenOpenen(payload, Number(matchId)).catch(() => 0)
  // Elke uitsluiting wordt een tuchtzaak (RVIO art. 7, lib/tucht-server.ts).
  await tuchtOpenen(payload, Number(matchId)).catch(() => 0)

  return {
    ok: true,
    status: updated.status,
    mail: { sent: mail.sent, reason: mail.reason },
    federation: { uploaded: federation.uploaded, reason: federation.reason },
  }
}
