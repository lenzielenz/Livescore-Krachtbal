import type { Payload } from 'payload'

import { isFederationLevel, userOfficialId } from './access'
import { withLock } from './async-mutex'
import { dateStrBE, formatTimeBE, shiftDateStr } from './datetime'
import { withDbLock } from './db-lock'
import { getOrCreateMatchSheet } from './matchsheet-data'
import { wedstrijdRegels } from './melding-tekst'
import { meld, meldEenmalig, relId } from './meldingen'
import { reeksNaam } from './reeksen'
import { beoordeel, LEEG_PROFIEL, type Beschikbaarheid, type PlanScheidsrechter, type PlanWedstrijd, type SrProfiel } from './scheidsrechter-planning'
import { blokVan } from './sr-beschikbaarheid'
import { bewaarBeschikbaarheid, laadBeschikbaarheid, laadProfielen } from './sr-beschikbaarheid-server'
import { srStand } from './sr-loopbaan-server'
import { verdiensten, type TeBetalen, type Verdienste } from './sr-verdienste'
import { srVerantwoordelijken } from './sr-toegang'
import { kmTarief } from './vergoeding-data'

// Van aanduiding tot fluitsignaal: wie fluit welke wedstrijd, en weet iedereen het?
//   aanduiden    de verantwoordelijke verdeelt; elke scheidsrechter krijgt één bericht met al zijn wedstrijden
//   akkoord      de scheidsrechter bevestigt. Dat geldt voor hém op díe dag: een andere scheidsrechter of een
//                andere dag, en de vraag staat er vanzelf opnieuw (er is niets om terug te zetten)
//   kan niet     de wedstrijd komt vrij, zijn beschikbaarheid klopt weer en de verantwoordelijke hoort het
//   doorgeven    enkel aan wie kan; de nieuwe bevestigt zelf en de verantwoordelijke hoort het
//   nemen        een vrije wedstrijd, enkel als er geen reden is om het niet te doen
//   rondvraag    iedereen die een open wedstrijd kan fluiten, krijgt de vraag; de eerste heeft ze
// Alles per wedstrijd onder één slot: twee scheidsrechters nemen nooit samen dezelfde.

export type Uitkomst = { ok: true } | { ok: false; status: number; error: string }
const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })

type Blad = { id: number; match?: unknown; assignedReferee?: unknown; srAkkoordDoor?: number | null; srAkkoordDag?: string | null }
type Wedstrijd = { id: number; date?: string | null; status?: string | null; reeks?: string | null; homeTeam?: unknown; awayTeam?: unknown; analyseOnly?: boolean | null; isDemo?: boolean | null }

/** Heeft de aangeduide scheidsrechter bevestigd, voor de dag waarop de wedstrijd nu staat? */
export function isAkkoord(s: Pick<Blad, 'assignedReferee' | 'srAkkoordDoor' | 'srAkkoordDag'>, datum: string | null | undefined): boolean {
  const ref = relId(s.assignedReferee)
  return ref != null && datum != null && s.srAkkoordDoor === ref && s.srAkkoordDag === dateStrBE(new Date(datum))
}

const ploeg = (v: unknown) => (v && typeof v === 'object' ? (v as { name?: unknown; club?: unknown }) : null)
export const wedstrijdNaam = (m: Pick<Wedstrijd, 'homeTeam' | 'awayTeam'>): string => `${String(ploeg(m.homeTeam)?.name ?? '?')} – ${String(ploeg(m.awayTeam)?.name ?? '?')}`
/** Eén of meer wedstrijden in een melding: per dag, het uur vooraan. */
const regels = (...l: Wedstrijd[]) => wedstrijdRegels(l.map((m) => ({ wat: wedstrijdNaam(m), datum: String(m.date) })))

const naarPlan = (m: Wedstrijd, scheidsrechter: number | null): PlanWedstrijd => {
  const at = new Date(String(m.date))
  return { matchId: Number(m.id), dag: dateStrBE(at), aftrap: at.getTime(), clubs: [relId(ploeg(m.homeTeam)?.club), relId(ploeg(m.awayTeam)?.club)], reeks: String(m.reeks ?? ''), scheidsrechter }
}

export type Personeel = {
  personen: (PlanScheidsrechter & { user: number | null; profiel: SrProfiel })[]
  beschikbaar: Beschikbaarheid
  /** De geplande wedstrijden per scheidsrechter in de periode. */
  van: Map<number, PlanWedstrijd[]>
}

/** Alles om te beoordelen wie iets kan fluiten tussen twee dagen. */
export async function laadPersoneel(payload: Payload, van: string, tot: string): Promise<Personeel> {
  const [officials, profielen, b, bladen] = await Promise.all([
    payload.find({ collection: 'officials', where: { type: { equals: 'scheidsrechter' } }, sort: 'name', depth: 1, limit: 2000, pagination: false, overrideAccess: true }),
    laadProfielen(payload),
    laadBeschikbaarheid(payload, { van, tot }),
    payload.find({
      collection: 'matchsheets',
      where: { and: [{ assignedReferee: { exists: true } }, { 'match.date': { greater_than_equal: `${shiftDateStr(van, -1)}T00:00:00.000Z` } }, { 'match.date': { less_than: `${shiftDateStr(tot, 2)}T00:00:00.000Z` } }] },
      select: { match: true, assignedReferee: true },
      depth: 2,
      limit: 5000,
      pagination: false,
      overrideAccess: true,
    }),
  ])
  const stand = await srStand(payload, officials.docs)
  const per = new Map<number, PlanWedstrijd[]>()
  for (const s of bladen.docs) {
    const m = s.match && typeof s.match === 'object' ? (s.match as unknown as Wedstrijd) : null
    const ref = relId(s.assignedReferee)
    if (!m?.date || ref == null || m.analyseOnly || m.isDemo) continue
    per.set(ref, [...(per.get(ref) ?? []), naarPlan(m, ref)])
  }
  return {
    personen: officials.docs.map((o) => {
      const user = o.user && typeof o.user === 'object' ? (o.user as { id?: unknown; club?: unknown }) : null
      const s = stand.get(Number(o.id))
      return { id: Number(o.id), naam: String(o.name ?? ''), club: relId(user?.club) ?? s?.club ?? null, user: relId(o.user), profiel: profielen.get(Number(o.id)) ?? LEEG_PROFIEL, beletsel: s?.beletsel ?? null, stage: s?.stage ?? false }
    }),
    beschikbaar: b.antwoorden,
    van: per,
  }
}

/** Waarom kan deze persoon deze wedstrijd niet fluiten? Leeg = hij kan, of vulde nog niets in. */
export function redenenTegen(m: Wedstrijd, officialId: number, p: Personeel): string[] {
  const wie = p.personen.find((x) => x.id === officialId)
  return wie ? beoordeel(naarPlan(m, null), wie, p.van.get(officialId) ?? [], p.beschikbaar).redenen : ['geen scheidsrechter']
}

/** Wie kan deze wedstrijd nog fluiten? Eerst wie zelf "kan" doorgaf, dan wie het minst fluit. */
export function wieKan(m: Wedstrijd, p: Personeel, behalve?: number | null): { id: number; naam: string; user: number | null; zeker: boolean }[] {
  const w = naarPlan(m, null)
  return p.personen
    .filter((x) => x.id !== behalve)
    .map((x) => ({ x, stand: beoordeel(w, x, p.van.get(x.id) ?? [], p.beschikbaar).stand, last: p.van.get(x.id)?.length ?? 0 }))
    .filter((k) => k.stand !== 'nee')
    .sort((a, b) => Number(b.stand === 'kan') - Number(a.stand === 'kan') || a.last - b.last || a.x.naam.localeCompare(b.x.naam))
    .map((k) => ({ id: k.x.id, naam: k.x.naam, user: k.x.user, zeker: k.stand === 'kan' }))
}

const personeelVoor = (payload: Payload, m: Wedstrijd) => {
  const dag = dateStrBE(new Date(String(m.date)))
  return laadPersoneel(payload, shiftDateStr(dag, -1), shiftDateStr(dag, 1))
}
const laadWedstrijd = async (payload: Payload, id: number) => (await payload.findByID({ collection: 'matches', id, depth: 1, disableErrors: true, overrideAccess: true })) as unknown as Wedstrijd | null
const opBeurt = <T>(payload: Payload, matchId: number, fn: () => Promise<T>) => withLock(`sr:${matchId}`, () => withDbLock(payload, 'scheidsrechter', matchId, fn))

/** De aanduiding wijzigen. Bevestigt iemand voor zichzelf, dan staat zijn akkoord er meteen bij. */
async function zet(payload: Payload, blad: Blad, m: Wedstrijd, ref: number | null, akkoord: boolean) {
  await payload.update({
    collection: 'matchsheets',
    id: blad.id,
    data: { assignedReferee: ref, srAkkoordDoor: akkoord ? ref : null, srAkkoordDag: akkoord ? dateStrBE(new Date(String(m.date))) : null },
    overrideAccess: true,
  })
}

const naamVan = async (payload: Payload, id: number | null) => (id == null ? '' : String((await payload.findByID({ collection: 'officials', id, depth: 0, disableErrors: true, overrideAccess: true }))?.name ?? ''))
const userVan = async (payload: Payload, id: number | null) => (id == null ? null : relId((await payload.findByID({ collection: 'officials', id, depth: 0, disableErrors: true, overrideAccess: true }))?.user))

export type SrActie = { actie: 'nemen' } | { actie: 'akkoord' } | { actie: 'kanniet' } | { actie: 'doorgeven'; naar: number }

/** Wat een scheidsrechter zelf doet met een wedstrijd. De federatie mag het ook, en dan zonder de controles. */
export async function srDoen(payload: Payload, user: { id?: unknown }, matchId: number, a: SrActie, nu = Date.now()): Promise<Uitkomst> {
  const mij = relId(userOfficialId(user))
  const fed = isFederationLevel(user)
  if (mij == null && (!fed || a.actie === 'nemen' || a.actie === 'akkoord')) return fout(400, 'Je account is nog niet gekoppeld aan een scheidsrechtersdossier.')
  const m = await laadWedstrijd(payload, matchId)
  if (!m || m.analyseOnly) return fout(404, 'Wedstrijd niet gevonden.')
  // Na de aftrap ligt het vast, ook als nog niemand de wedstrijd startte. De federatie kan het nog rechtzetten.
  const voorbij = !(new Date(String(m.date)).getTime() > nu)
  if (m.status !== 'scheduled' || (voorbij && !fed)) return fout(409, 'Deze wedstrijd is al begonnen of gespeeld.')

  return opBeurt(payload, matchId, async () => {
    const blad = (await getOrCreateMatchSheet(payload, matchId)) as unknown as Blad
    const ref = relId(blad.assignedReferee)
    const vanMij = mij != null && ref === mij
    const verantwoordelijken = async () => (await srVerantwoordelijken(payload)).filter((x) => x !== relId(user.id))

    if (a.actie === 'nemen') {
      if (vanMij) return { ok: true }
      if (ref != null) return fout(409, 'Een andere scheidsrechter was je net voor.')
      const p = await personeelVoor(payload, m)
      // Zei hij eerder "kan niet", dan telt dat hier niet: door ze te nemen, zegt hij dat hij wél kan.
      const redenen = redenenTegen(m, mij!, p).filter((r) => r !== 'kan niet')
      if (redenen.length && !fed) return fout(409, `Dat past niet: ${redenen.join(', ')}.`)
      await zet(payload, blad, m, mij, true)
      const at = new Date(String(m.date))
      await bewaarBeschikbaarheid(payload, mij!, [{ dag: dateStrBE(at), antwoord: { [blokVan(at.getTime())]: 'ja' } }])
      await meld(payload, await verantwoordelijken(), { titel: `✅ ${await naamVan(payload, mij)} neemt een wedstrijd`, tekst: regels(m), url: '/beheer/scheidsrechters' }).catch(() => 0)
      return { ok: true }
    }

    if (!vanMij && !fed) return fout(403, 'Deze wedstrijd is niet (meer) van jou.')
    if (ref == null) return fout(409, 'Deze wedstrijd heeft nog geen scheidsrechter.')
    if (a.actie === 'akkoord') {
      if (!vanMij) return fout(403, 'Enkel de scheidsrechter zelf bevestigt.')
      await zet(payload, blad, m, ref, true)
      return { ok: true }
    }
    if (a.actie === 'kanniet') {
      await zet(payload, blad, m, null, false)
      const at = new Date(String(m.date))
      if (vanMij) await bewaarBeschikbaarheid(payload, ref, [{ dag: dateStrBE(at), antwoord: { [blokVan(at.getTime())]: 'nee' } }])
      await meld(payload, await verantwoordelijken(), { titel: `✕ ${await naamVan(payload, ref)} kan niet fluiten`, tekst: regels(m), url: '/beheer/scheidsrechters' }).catch(() => 0)
      if (!vanMij) await meld(payload, [await userVan(payload, ref)], { titel: '🧑‍⚖️ Je fluit een wedstrijd niet meer', tekst: regels(m), url: '/scheidsrechter/portaal' }).catch(() => 0)
      return { ok: true }
    }
    if (a.naar === ref) return { ok: true }
    const p = await personeelVoor(payload, m)
    const nieuw = p.personen.find((x) => x.id === a.naar)
    if (!nieuw) return fout(404, 'Scheidsrechter niet gevonden.')
    // De redenen zelf blijven privé: die gaan over de afspraken met een ander.
    if (!fed && redenenTegen(m, a.naar, p).length) return fout(409, `${nieuw.naam} kan deze wedstrijd niet fluiten.`)
    await zet(payload, blad, m, a.naar, false)
    const door = await naamVan(payload, ref)
    await meld(payload, [nieuw.user], { titel: `🧑‍⚖️ ${door} vraagt of jij fluit`, tekst: regels(m), url: '/scheidsrechter/portaal' }).catch(() => 0)
    await meld(payload, await verantwoordelijken(), { titel: `🔁 ${door} geeft door aan ${nieuw.naam}`, tekst: regels(m), url: '/beheer/scheidsrechters' }).catch(() => 0)
    return { ok: true }
  })
}

/**
 * De verdeling bewaren. Enkel wat verandert wordt geschreven; elke scheidsrechter krijgt één bericht, hoeveel
 * wedstrijden er ook bijkomen of wegvallen. Onbekende scheidsrechter → niets wordt bewaard.
 */
export async function aanduiden(payload: Payload, lijst: { matchId: number; officialId: number | null }[]): Promise<{ ok: true; gewijzigd: number } | { ok: false; status: number; error: string }> {
  const ids = [...new Set(lijst.map((x) => x.officialId).filter((x): x is number => x != null))]
  const bekend = ids.length ? await payload.find({ collection: 'officials', where: { id: { in: ids } }, depth: 0, limit: ids.length, overrideAccess: true }) : { docs: [] }
  const mist = ids.find((id) => !bekend.docs.some((o) => Number(o.id) === id))
  if (mist != null) return { ok: false, status: 400, error: `Scheidsrechter ${mist} bestaat niet.` }

  let gewijzigd = 0
  const erbij = new Map<number, Wedstrijd[]>()
  const weg = new Map<number, Wedstrijd[]>()
  const bij = (m: Map<number, Wedstrijd[]>, k: number, w: Wedstrijd) => m.set(k, [...(m.get(k) ?? []), w])
  for (const x of lijst) {
    const m = await laadWedstrijd(payload, x.matchId)
    if (!m || m.status === 'finished') continue
    await opBeurt(payload, x.matchId, async () => {
      const blad = (await getOrCreateMatchSheet(payload, x.matchId)) as unknown as Blad
      const vorige = relId(blad.assignedReferee)
      if (vorige === x.officialId) return
      await zet(payload, blad, m, x.officialId, false)
      gewijzigd += 1
      if (x.officialId != null) bij(erbij, x.officialId, m)
      if (vorige != null) bij(weg, vorige, m)
    })
  }
  for (const [id, l] of erbij) {
    await meld(payload, [await userVan(payload, id)], { titel: l.length === 1 ? '🧑‍⚖️ Bevestig je wedstrijd' : `🧑‍⚖️ Bevestig ${l.length} wedstrijden`, tekst: regels(...l), url: '/scheidsrechter/portaal' }).catch(() => 0)
  }
  for (const [id, l] of weg) {
    await meld(payload, [await userVan(payload, id)], { titel: l.length === 1 ? '🧑‍⚖️ Je fluit een wedstrijd niet meer' : `🧑‍⚖️ Je fluit ${l.length} wedstrijden niet meer`, tekst: regels(...l), url: '/scheidsrechter/portaal' }).catch(() => 0)
  }
  return { ok: true, gewijzigd }
}

/** Vraag het aan iedereen die deze open wedstrijd kan fluiten. Per persoon hoogstens één keer per wedstrijd en dag. */
export async function rondvraag(payload: Payload, matchId: number): Promise<{ ok: true; gevraagd: number } | { ok: false; status: number; error: string }> {
  const m = await laadWedstrijd(payload, matchId)
  if (!m || m.analyseOnly) return { ok: false, status: 404, error: 'Wedstrijd niet gevonden.' }
  if (m.status !== 'scheduled' || new Date(String(m.date)).getTime() < Date.now()) return { ok: false, status: 409, error: 'Deze wedstrijd is al begonnen of gespeeld.' }
  const blad = (await getOrCreateMatchSheet(payload, matchId)) as unknown as Blad
  if (relId(blad.assignedReferee) != null) return { ok: false, status: 409, error: 'Deze wedstrijd heeft al een scheidsrechter.' }
  let gevraagd = 0
  for (const k of wieKan(m, await personeelVoor(payload, m))) {
    if (k.user == null) continue
    gevraagd += await meldEenmalig(payload, [k.user], { titel: '🙋 Kan jij fluiten?', tekst: regels(m), url: '/scheidsrechter/portaal?tab=vrij', sleutel: `sr-rondvraag|${matchId}|${k.id}|${dateStrBE()}` })
  }
  return { ok: true, gevraagd }
}

/** Dagelijks: wie de komende vijf dagen fluit en nog niet bevestigde, krijgt één herinnering. */
export async function akkoordHerinneringen(payload: Payload, nu: Date = new Date()): Promise<number> {
  const res = await payload.find({
    collection: 'matchsheets',
    where: { and: [{ assignedReferee: { exists: true } }, { 'match.status': { equals: 'scheduled' } }, { 'match.date': { greater_than: nu.toISOString() } }, { 'match.date': { less_than: new Date(nu.getTime() + 5 * 86_400_000).toISOString() } }] },
    depth: 2,
    limit: 1000,
    pagination: false,
    overrideAccess: true,
  })
  let n = 0
  for (const s of res.docs as unknown as Blad[]) {
    const m = s.match && typeof s.match === 'object' ? (s.match as Wedstrijd) : null
    if (!m || m.analyseOnly || m.isDemo || isAkkoord(s, m.date)) continue
    const ref = relId(s.assignedReferee)
    const user = await userVan(payload, ref)
    if (user != null) n += await meldEenmalig(payload, [user], { titel: '🧑‍⚖️ Bevestig je wedstrijd', tekst: regels(m), url: '/scheidsrechter/portaal', sleutel: `sr-akkoord|${m.id}|${ref}|${dateStrBE(new Date(String(m.date)))}` })
  }
  return n
}

/** Mijn komende wedstrijden, kort: voor de tegel op Start. */
export async function mijnAanduidingen(payload: Payload, officialId: number, nu: Date = new Date()): Promise<{ id: number; wat: string; datum: string; akkoord: boolean }[]> {
  const res = await payload.find({
    collection: 'matchsheets',
    where: { and: [{ assignedReferee: { equals: officialId } }, { 'match.status': { equals: 'scheduled' } }, { 'match.date': { greater_than: nu.toISOString() } }] },
    select: { match: true, assignedReferee: true, srAkkoordDoor: true, srAkkoordDag: true },
    depth: 2,
    limit: 100,
    overrideAccess: true,
  })
  return (res.docs as unknown as Blad[])
    .flatMap((s) => {
      const m = s.match && typeof s.match === 'object' ? (s.match as Wedstrijd) : null
      return m?.date && !m.analyseOnly && !m.isDemo ? [{ id: Number(m.id), wat: wedstrijdNaam(m), datum: String(m.date), akkoord: isAkkoord(s, m.date) }] : []
    })
    .sort((a, b) => a.datum.localeCompare(b.datum))
}

// ── Het portaal ──────────────────────────────────────────────────────────────────────────────────────

export type FluitWedstrijd = {
  id: number
  wat: string
  reeks: string
  datum: string
  uur: string
  terrein: string
  route: string | null
  status: string
  blad: string | null
  akkoord: boolean
  /** Moet ze nog beginnen? Dan kan ik nog bevestigen, afzeggen of doorgeven. */
  kanNog: boolean
  /** Aan wie kan ik ze doorgeven? Enkel bij mijn eigen komende wedstrijden. */
  naar: { id: number; naam: string }[]
  /** Waarom past deze vrije wedstrijd niet bij mij? */
  redenen: string[]
  /** Wat ik ervoor krijg: vergoeding en kilometers. */
  verdienste: Verdienste
}

/** Mijn wedstrijden (van twee dagen terug, om het blad af te werken) en de vrije waar ik uit kan kiezen. */
export async function portaal(payload: Payload, officialId: number, nu: Date = new Date()): Promise<{ mijn: FluitWedstrijd[]; vrij: FluitWedstrijd[] }> {
  const vandaag = dateStrBE(nu)
  const [res, p, perKm] = await Promise.all([
    payload.find({
      collection: 'matches',
      where: { and: [{ date: { greater_than: new Date(nu.getTime() - 14 * 86_400_000).toISOString() } }, { date: { less_than: new Date(nu.getTime() + 120 * 86_400_000).toISOString() } }, { analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }] },
      select: { date: true, status: true, reeks: true, homeTeam: true, awayTeam: true },
      sort: 'date',
      depth: 2,
      limit: 3000,
      pagination: false,
      overrideAccess: true,
    }),
    laadPersoneel(payload, shiftDateStr(vandaag, -1), shiftDateStr(vandaag, 121)),
    kmTarief(payload),
  ])
  const bladen = res.docs.length
    ? await payload.find({ collection: 'matchsheets', where: { match: { in: res.docs.map((m) => m.id) } }, select: { match: true, assignedReferee: true, status: true, srAkkoordDoor: true, srAkkoordDag: true, refereeKm: true }, depth: 0, limit: 3000, pagination: false, overrideAccess: true })
    : { docs: [] }
  const bladVan = new Map(bladen.docs.map((s) => [relId(s.match), s as unknown as Blad & { status?: string | null; refereeKm?: number | null }]))
  const mijn: Omit<FluitWedstrijd, 'verdienste'>[] = []
  const vrij: Omit<FluitWedstrijd, 'verdienste'>[] = []
  const betaal = new Map<number, TeBetalen>()
  for (const m of res.docs as unknown as Wedstrijd[]) {
    const s = bladVan.get(Number(m.id))
    const ref = relId(s?.assignedReferee)
    const komt = m.status === 'scheduled' && new Date(String(m.date)) > nu
    const eigen = ref === officialId
    if (eigen ? m.status === 'finished' && s?.status === 'ingediend' : ref != null || !komt) continue
    const club = ploeg(m.homeTeam)?.club as { id?: unknown; name?: unknown; plaats?: unknown; accommodatie?: unknown; lat?: number | null; lng?: number | null } | null | undefined
    const adres = club && typeof club === 'object' ? String(club.accommodatie || club.plaats || '').trim() : ''
    betaal.set(Number(m.id), { id: Number(m.id), dag: dateStrBE(new Date(String(m.date))), club: relId(club), terrein: typeof club === 'object' ? club : null, km: m.status === 'finished' ? s?.refereeKm : null })
    const w: Omit<FluitWedstrijd, 'verdienste'> = {
      id: Number(m.id),
      wat: wedstrijdNaam(m),
      reeks: reeksNaam(m.reeks),
      datum: String(m.date),
      uur: formatTimeBE(String(m.date)),
      terrein: club && typeof club === 'object' ? String(club.plaats || club.name || '') : '',
      route: adres ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adres)}` : null,
      status: String(m.status),
      blad: s?.status ?? null,
      akkoord: s ? isAkkoord(s, m.date) : false,
      kanNog: komt,
      naar: eigen && komt ? wieKan(m, p, officialId).map(({ id, naam }) => ({ id, naam })) : [],
      redenen: eigen ? [] : redenenTegen(m, officialId, p),
    }
    if (eigen) mijn.push(w)
    else vrij.push(w)
  }
  const profiel = p.personen.find((x) => x.id === officialId)?.profiel ?? LEEG_PROFIEL
  const van = (l: { id: number }[]) => l.map((w) => betaal.get(w.id)!)
  const metGeld = (l: Omit<FluitWedstrijd, 'verdienste'>[], al: TeBetalen[]) => {
    const geld = verdiensten(van(l), profiel, perKm, al)
    return l.map((w) => ({ ...w, verdienste: geld.get(w.id)! }))
  }
  return { mijn: metGeld(mijn, []), vrij: metGeld(vrij, van(mijn)) }
}
