import type { Payload, Where } from 'payload'

import { isFederationLevel, userOfficialId } from './access'
import { competitionWhere } from './analyse-access'
import { boeteManueel } from './boetes'
import { formatDateBE } from './datetime'
import { withDbLock } from './db-lock'
import { meld, relId } from './meldingen'
import { seizoenStartJaar } from './registratie'
import { isSupportersMode } from './score-mode'
import { type Examen, FASE_LABEL, gemiddelde, leesLoopbaan, leesScores, lidInOrde, type Scores, type SeizoenAntwoord, srBeletsel, srFase, type SrFase, type SrLoopbaan, STAGE_DOEL, weigering } from './sr-loopbaan'
import { magScheidsrechtersVerdelen, srVerantwoordelijken } from './sr-toegang'

// Opleiding en brevet op de databank (regels: lib/sr-loopbaan.ts). Het comité leidt op, een begeleider beoordeelt de
// stagewedstrijden, de scheidsrechter ziet zijn eigen dossier. Wie nog geen examen heeft, staat bij het verdelen
// vanzelf bij "kan niet" (lib/scheidsrechter-planning.ts).

type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
const kort = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)
const naamVan = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: unknown }).name ?? '') : '')

export type Evaluatie = { id: number; op: string; wat: string; door: string; stage: boolean; gunstig: boolean; scores: Scores; cijfer: number; tekst: string }
type LidVeld = { soortLid?: string | null; vergunningsstatus?: string | null; registratieStatus?: string | null; actief?: boolean | null; club?: unknown }

async function laadAlles(payload: Payload, ids?: number[]) {
  const w: Where = ids ? { official: { in: ids } } : {}
  const [l, e] = await Promise.all([
    payload.find({ collection: 'sr-loopbanen', where: w, depth: 0, limit: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'sr-evaluaties', where: w, depth: 0, sort: '-op', limit: 0, pagination: false, overrideAccess: true }),
  ])
  const loopbaan = new Map(l.docs.map((d) => [relId(d.official)!, leesLoopbaan(d as unknown as Record<string, unknown>)]))
  const evaluaties = new Map<number, Evaluatie[]>()
  for (const d of e.docs) {
    const k = relId(d.official)!
    const scores = (d.scores ?? {}) as Scores
    evaluaties.set(k, [...(evaluaties.get(k) ?? []), { id: Number(d.id), op: String(d.op), wat: d.wat ?? '', door: d.doorNaam ?? '', stage: Boolean(d.stage), gunstig: Boolean(d.gunstig), scores, cijfer: gemiddelde(scores), tekst: d.tekst ?? '' }])
  }
  return { loopbaan, evaluaties }
}
const gunstige = (e: Evaluatie[] | undefined) => (e ?? []).filter((x) => x.stage && x.gunstig).length

/** De lidfiche achter elk scheidsrechtersaccount: official-id → velden, om te zien of zijn vergunning in orde is. */
async function ledenVan(payload: Payload, officials: { id: unknown; user?: unknown }[]): Promise<Map<number, LidVeld>> {
  const spelerVan = new Map<number, number>()
  for (const o of officials) {
    const s = o.user && typeof o.user === 'object' ? relId((o.user as { player?: unknown }).player) : null
    if (s != null) spelerVan.set(Number(o.id), s)
  }
  if (!spelerVan.size) return new Map()
  const p = await payload.find({ collection: 'players', where: { id: { in: [...spelerVan.values()] } }, select: { soortLid: true, vergunningsstatus: true, registratieStatus: true, actief: true, club: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
  const van = new Map(p.docs.map((x) => [Number(x.id), x as LidVeld]))
  return new Map([...spelerVan].flatMap(([o, s]) => (van.has(s) ? [[o, van.get(s)!] as const] : [])))
}

/** Voor het verdelen: wie mag nog niet fluiten en waarom, wie is stagiair, en de club van wie geen account heeft. */
export async function srStand(payload: Payload, officials: { id: unknown; user?: unknown }[]): Promise<Map<number, { beletsel: string | null; stage: boolean; club: number | null }>> {
  const [{ loopbaan, evaluaties }, leden, vrij] = await Promise.all([laadAlles(payload), ledenVan(payload, officials), isSupportersMode(payload)])
  return new Map(
    officials.map((o) => {
      const id = Number(o.id)
      const l = loopbaan.get(id)
      const n = gunstige(evaluaties.get(id))
      const f = srFase(l, n)
      return [id, { beletsel: srBeletsel(l, n, vrij ? null : lidInOrde(leden.get(id))), stage: f === 'stage' || f === 'toekennen', club: l?.club ?? relId(leden.get(id)?.club) }]
    }),
  )
}

export type SrDossier = {
  id: number
  naam: string
  club: number | null
  clubNaam: string
  fase: SrFase
  loopbaan: SrLoopbaan | null
  begeleider: string
  evaluaties: Evaluatie[]
  gunstig: number
  /** Vergunning dit seizoen; null = geen lidfiche gekoppeld. */
  lid: boolean | null
  oproepen: { ja: number; nee: number; teVeel: boolean }
  volgend: SeizoenAntwoord | null
}
export type SrClubStand = { id: number; naam: string; actief: number; opleiding: number; weigert: number; boete: boolean }
export type OpleidingBeeld = { dossiers: SrDossier[]; clubs: SrClubStand[]; seizoen: string; magBoete: boolean; bedrag: number | null }

const seizoenNaam = (j: number) => `${j}-${j + 1}`
const boeteTekst = (j: number) => `Geen actieve scheidsrechter ${seizoenNaam(j)}`

async function dossiersVan(payload: Payload, nu: Date, enkel?: number): Promise<SrDossier[]> {
  const jaar = seizoenStartJaar(nu)
  const [{ loopbaan, evaluaties }, officials, beschikbaar, clubs] = await Promise.all([
    laadAlles(payload, enkel != null ? [enkel] : undefined),
    payload.find({ collection: 'officials', where: enkel != null ? { id: { equals: enkel } } : { type: { equals: 'scheidsrechter' } }, depth: 1, sort: 'name', limit: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'sr-beschikbaarheid', where: { and: [{ dag: { greater_than_equal: `${jaar}-07-01` } }, { dag: { less_than: `${jaar + 1}-07-01` } }, ...(enkel != null ? [{ official: { equals: enkel } }] : [])] }, depth: 0, limit: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'clubs', select: { name: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true }),
  ])
  const leden = await ledenVan(payload, officials.docs)
  const clubNaam = new Map(clubs.docs.map((c) => [Number(c.id), String(c.name ?? '')]))
  const dagen = new Map<number, { ja: boolean; nee: boolean }[]>()
  for (const d of beschikbaar.docs) {
    const a = [d.voormiddag, d.namiddag, d.avond]
    if (a.some(Boolean)) dagen.set(relId(d.official)!, [...(dagen.get(relId(d.official)!) ?? []), { ja: a.includes('ja'), nee: a.includes('nee') }])
  }
  const begeleiders = new Map(officials.docs.map((o) => [Number(o.id), String(o.name)]))
  const missend = [...loopbaan.values()].map((l) => l.begeleider).filter((b): b is number => b != null && !begeleiders.has(b))
  if (missend.length) for (const o of (await payload.find({ collection: 'officials', where: { id: { in: missend } }, depth: 0, limit: 0, pagination: false, overrideAccess: true })).docs) begeleiders.set(Number(o.id), String(o.name))
  return officials.docs.map((o) => {
    const id = Number(o.id)
    const l = loopbaan.get(id) ?? null
    const e = evaluaties.get(id) ?? []
    const club = (o.user && typeof o.user === 'object' ? relId((o.user as { club?: unknown }).club) : null) ?? l?.club ?? relId(leden.get(id)?.club)
    return {
      id,
      naam: String(o.name),
      club,
      clubNaam: club != null ? (clubNaam.get(club) ?? '') : '',
      fase: srFase(l, gunstige(e)),
      loopbaan: l,
      begeleider: l?.begeleider != null ? (begeleiders.get(l.begeleider) ?? '') : '',
      evaluaties: e,
      gunstig: gunstige(e),
      lid: lidInOrde(leden.get(id)),
      oproepen: weigering(dagen.get(id) ?? []),
      volgend: l?.seizoenen[String(jaar + 1)] ?? null,
    }
  })
}

/** Alles voor /beheer/opleiding: de kandidaten per fase, de scheidsrechters, en welke club er geen heeft. */
export async function opleidingBeeld(payload: Payload, user: unknown, nu: Date = new Date()): Promise<OpleidingBeeld> {
  const jaar = seizoenStartJaar(nu)
  const [dossiers, ploegen, boetes, soort] = await Promise.all([
    dossiersVan(payload, nu),
    payload.find({ collection: 'teams', where: competitionWhere(), select: { club: true }, depth: 1, limit: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'boetes', where: { omschrijving: { equals: boeteTekst(jaar) } }, select: { club: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'boete-soorten', where: { naam: { like: 'actieve' } }, depth: 0, limit: 1, overrideAccess: true }),
  ])
  const clubs = new Map<number, SrClubStand>()
  for (const t of ploegen.docs) {
    const c = relId(t.club)
    if (c != null && !clubs.has(c)) clubs.set(c, { id: c, naam: naamVan(t.club), actief: 0, opleiding: 0, weigert: 0, boete: boetes.docs.some((b) => relId(b.club) === c) })
  }
  for (const d of dossiers) {
    const c = d.club != null ? clubs.get(d.club) : null
    if (!c) continue
    if (d.fase !== 'brevet') c.opleiding++
    else if (!d.loopbaan?.inactief && d.lid !== false) {
      if (d.oproepen.teVeel) c.weigert++
      else c.actief++
    }
  }
  return { dossiers, clubs: [...clubs.values()].sort((a, b) => a.actief - b.actief || a.naam.localeCompare(b.naam)), seizoen: seizoenNaam(jaar), magBoete: isFederationLevel(user as never), bedrag: soort.docs[0]?.bedrag ?? null }
}

export type TeBeoordelen = { match: number; official: number; naam: string; wat: string; datum: string }
/** Het eigen dossier in het portaal, en wat deze persoon als begeleider nog moet beoordelen. */
export async function mijnLoopbaan(payload: Payload, officialId: number, nu: Date = new Date()): Promise<{ dossier: SrDossier | null; seizoen: string; beoordelen: TeBeoordelen[] }> {
  const jaar = seizoenStartJaar(nu)
  const [d, onder] = await Promise.all([
    dossiersVan(payload, nu, officialId),
    payload.find({ collection: 'sr-loopbanen', where: { and: [{ begeleider: { equals: officialId } }, { brevetOp: { exists: false } }] }, depth: 0, limit: 50, overrideAccess: true }),
  ])
  return { dossier: d[0] ?? null, seizoen: seizoenNaam(jaar + 1), beoordelen: await teBeoordelen(payload, onder.docs.map((x) => relId(x.official)!), null, nu) }
}

/** De gespeelde wedstrijden van deze scheidsrechters die nog niemand beoordeelde. */
export async function teBeoordelen(payload: Payload, officials: number[], sinds: string | null, nu: Date = new Date()): Promise<TeBeoordelen[]> {
  if (!officials.length) return []
  const [bladen, al, namen] = await Promise.all([
    payload.find({
      collection: 'matchsheets',
      where: { and: [{ assignedReferee: { in: officials } }, { 'match.date': { less_than: nu.toISOString() } }, { 'match.date': { greater_than_equal: sinds ?? new Date(nu.getTime() - 120 * 86_400_000).toISOString() } }] },
      select: { match: true, assignedReferee: true },
      depth: 2,
      limit: 200,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({ collection: 'sr-evaluaties', where: { official: { in: officials } }, select: { match: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true }),
    payload.find({ collection: 'officials', where: { id: { in: officials } }, depth: 0, limit: officials.length, overrideAccess: true }),
  ])
  const klaar = new Set(al.docs.map((x) => relId(x.match)))
  const naam = new Map(namen.docs.map((o) => [Number(o.id), String(o.name)]))
  return bladen.docs
    .flatMap((b) => {
      const m = b.match && typeof b.match === 'object' ? b.match : null
      const o = relId(b.assignedReferee)
      if (!m || o == null || m.analyseOnly || m.isDemo || m.afgelast || klaar.has(Number(m.id))) return []
      return [{ match: Number(m.id), official: o, naam: naam.get(o) ?? '', wat: `${naamVan(m.homeTeam)} – ${naamVan(m.awayTeam)}`, datum: String(m.date) }]
    })
    .sort((a, b) => b.datum.localeCompare(a.datum))
}

export type LoopbaanActie = 'kandidaat' | 'examen' | 'instellen' | 'brevet' | 'evalueren' | 'seizoen' | 'boete'

export async function loopbaanActie(payload: Payload, me: { id?: unknown }, actie: LoopbaanActie, v: Record<string, unknown>, nu: Date = new Date()): Promise<{ ok: true; id?: number } | Fout> {
  const mij = relId(userOfficialId(me))
  const wie = kort((me as { name?: unknown }).name, 80) || kort((me as { email?: unknown }).email, 80).split('@')[0]!
  if (actie === 'seizoen') {
    if (mij == null) return fout(403, 'Je account is nog niet gekoppeld aan een scheidsrechtersdossier.')
    const a = String(v.antwoord) as SeizoenAntwoord
    if (!['ja', 'soms', 'nee'].includes(a)) return fout(400, 'Kies een antwoord.')
    const jaar = String(seizoenStartJaar(nu) + 1)
    await opLoopbaan(payload, mij, (l) => ({ seizoenen: { ...(l?.seizoenen ?? {}), [jaar]: a } }))
    return { ok: true }
  }
  const verdeler = await magScheidsrechtersVerdelen(payload, me)
  if (actie === 'kandidaat') return verdeler ? kandidaat(payload, v, nu) : fout(403, 'Enkel het scheidsrechterscomité.')
  if (actie === 'boete') return isFederationLevel(me as never) ? boete(payload, v, nu) : fout(403, 'Enkel de federatie.')

  const id = Number(v.official)
  const o = Number.isInteger(id) && id > 0 ? await payload.findByID({ collection: 'officials', id, depth: 0, disableErrors: true, overrideAccess: true }) : null
  if (!o || (!verdeler && actie !== 'evalueren')) return fout(verdeler ? 404 : 403, verdeler ? 'Scheidsrechter niet gevonden.' : 'Enkel het scheidsrechterscomité.')
  const { loopbaan, evaluaties } = await laadAlles(payload, [id])
  const l = loopbaan.get(id) ?? null
  const fase = srFase(l, gunstige(evaluaties.get(id)))
  const naarHem = (titel: string, tekst: string) => meld(payload, [relId(o.user)].filter((x) => x !== relId(me.id)), { titel, tekst, url: '/scheidsrechter/portaal?tab=dossier' }).catch(() => 0)

  if (actie === 'evalueren') {
    if (id === mij) return fout(403, 'Jezelf beoordelen kan niet.')
    if (!verdeler && (mij == null || l?.begeleider !== mij)) return fout(403, 'Enkel zijn begeleider of het comité.')
    const scores = leesScores(v.scores)
    if (!scores) return fout(400, 'Geef elk onderdeel een cijfer.')
    const matchId = Number(v.match) > 0 ? Number(v.match) : null
    const m = matchId != null ? await payload.findByID({ collection: 'matches', id: matchId, depth: 1, disableErrors: true, overrideAccess: true }) : null
    if (matchId != null) {
      const blad = m ? (await payload.find({ collection: 'matchsheets', where: { match: { equals: matchId } }, depth: 0, limit: 1, overrideAccess: true })).docs[0] : null
      if (!m || relId(blad?.assignedReferee) !== id) return fout(409, `${o.name} floot deze wedstrijd niet.`)
      if (new Date(String(m.date)).getTime() > nu.getTime()) return fout(409, 'Deze wedstrijd is nog niet gespeeld.')
    }
    const wat = m ? `${naamVan(m.homeTeam)} – ${naamVan(m.awayTeam)} · ${formatDateBE(String(m.date))}` : kort(v.wat, 120)
    if (wat.length < 3) return fout(400, 'Welke wedstrijd?')
    const stage = fase === 'stage' || fase === 'toekennen'
    const data = { official: id, match: matchId, wat, door: Number(me.id), doorNaam: wie, op: nu.toISOString(), stage, gunstig: v.gunstig === true, scores, tekst: kort(v.tekst, 3000) }
    const sleutel = `${id}:${matchId ?? wat.toLowerCase()}:${me.id}`
    const al = (await payload.find({ collection: 'sr-evaluaties', where: { sleutel: { equals: sleutel } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    if (al) await payload.update({ collection: 'sr-evaluaties', id: al.id, data: { ...data, stage: al.stage }, overrideAccess: true })
    else await payload.create({ collection: 'sr-evaluaties', data: { ...data, sleutel }, overrideAccess: true })
    await naarHem(`⭐ Evaluatie: ${String(gemiddelde(scores)).replace('.', ',')} op 5`, wat)
    if (!verdeler) await meld(payload, await srVerantwoordelijken(payload), { titel: `⭐ ${wie} beoordeelde ${o.name}`, tekst: `${wat} · ${data.gunstig ? 'gunstig' : 'niet gunstig'}`, url: `/beheer/opleiding?id=${id}` }).catch(() => 0)
    return { ok: true }
  }
  if (actie === 'examen') {
    const soort = v.soort === 'praktijk' ? 'praktijk' : v.soort === 'theorie' ? 'theorie' : null
    if (!soort || !l?.gestart || l.brevetOp) return fout(409, 'Deze persoon is niet in opleiding.')
    if (soort === 'praktijk' && !l.theorie?.geslaagd) return fout(409, 'Eerst het theorie-examen.')
    const s = v.score === '' || v.score == null ? null : Number(String(v.score).replace(',', '.'))
    if (s != null && !(s >= 0 && s <= 100)) return fout(400, 'De score is een percentage.')
    const e: Examen = { op: nu.toISOString(), geslaagd: v.geslaagd === true, score: s, door: wie }
    await opLoopbaan(payload, id, () => ({ [soort]: e }))
    await naarHem(e.geslaagd ? `🎓 Geslaagd: ${FASE_LABEL[soort].toLowerCase()}` : `${FASE_LABEL[soort]}: nog niet geslaagd`, e.geslaagd ? (soort === 'theorie' ? 'Volgende stap: praktijk.' : 'Volgende stap: stage.') : 'Je mag opnieuw proberen.')
    return { ok: true }
  }
  if (actie === 'instellen') {
    const data: Record<string, unknown> = {}
    if (v.stageDoel != null) {
      const n = Number(v.stageDoel)
      if (!Number.isInteger(n) || n < 1 || n > 20) return fout(400, 'Kies 1 tot 20 wedstrijden.')
      data.stageDoel = n
    }
    if ('begeleider' in v) {
      const b = Number(v.begeleider) || null
      if (b === id) return fout(400, 'Kies iemand anders.')
      data.begeleider = b
      const bo = b != null ? await payload.findByID({ collection: 'officials', id: b, depth: 0, disableErrors: true, overrideAccess: true }) : null
      if (b != null && !bo) return fout(404, 'Begeleider niet gevonden.')
      if (bo) await meld(payload, [relId(bo.user)], { titel: `🧑‍🏫 Je begeleidt ${o.name}`, tekst: 'Beoordeel zijn stagewedstrijden in je portaal.', url: '/scheidsrechter/portaal?tab=dossier' }).catch(() => 0)
    }
    if ('club' in v) data.club = Number(v.club) || null
    if ('inactief' in v) data.inactief = v.inactief === true
    if (!Object.keys(data).length) return fout(400, 'Niets te bewaren.')
    await opLoopbaan(payload, id, () => data)
    return { ok: true }
  }
  if (actie === 'brevet') {
    if (fase !== 'toekennen') return fout(409, fase === 'brevet' ? 'Deze persoon heeft zijn brevet al.' : 'Eerst beide examens en een gunstige stage.')
    await opLoopbaan(payload, id, () => ({ brevetOp: nu.toISOString(), brevetNr: kort(v.nr, 40) || null }))
    await naarHem('🏅 Je hebt je brevet!', 'Proficiat, je bent scheidsrechter van de federatie.')
    return { ok: true }
  }
  return fout(400, 'Onbekende actie.')
}

/** Eén loopbaan per scheidsrechter bijwerken, of ze aanmaken. */
async function opLoopbaan(payload: Payload, official: number, maak: (l: SrLoopbaan | null) => Record<string, unknown>) {
  await withDbLock(payload, 'loopbaan', official, async () => {
    const d = (await payload.find({ collection: 'sr-loopbanen', where: { official: { equals: official } }, depth: 0, limit: 1, overrideAccess: true })).docs[0]
    const data = maak(d ? leesLoopbaan(d as unknown as Record<string, unknown>) : null)
    if (d) await payload.update({ collection: 'sr-loopbanen', id: d.id, data: data as never, overrideAccess: true })
    else await payload.create({ collection: 'sr-loopbanen', data: { official, stageDoel: STAGE_DOEL, ...data } as never, overrideAccess: true })
  })
}

/** Iemand start de opleiding: een lid uit het bestand (met zijn account erbij), of enkel een naam. */
async function kandidaat(payload: Payload, v: Record<string, unknown>, nu: Date): Promise<{ ok: true; id: number } | Fout> {
  const speler = Number(v.speler) > 0 ? await payload.findByID({ collection: 'players', id: Number(v.speler), depth: 0, disableErrors: true, overrideAccess: true }) : null
  const naam = speler ? String(speler.name) : kort(v.naam, 80).replace(/\s+/g, ' ')
  if (naam.length < 3) return fout(400, 'Wie start de opleiding?')
  const account = speler ? (await payload.find({ collection: 'users', where: { player: { equals: speler.id } }, depth: 0, limit: 1, overrideAccess: true })).docs[0] : null
  const al = account?.official ? { docs: [{ id: relId(account.official)! }] } : await payload.find({ collection: 'officials', where: { and: [{ name: { equals: naam } }, { type: { equals: 'scheidsrechter' } }] }, depth: 0, limit: 1, overrideAccess: true })
  if (al.docs[0]) return fout(409, `${naam} staat al bij de scheidsrechters.`)
  if (account && !isFederationLevel(account as never)) {
    const rollen = ((account.roles ?? []) as string[]).filter((r) => r !== 'viewer')
    await payload.update({ collection: 'users', id: account.id, data: { roles: [...new Set([...rollen, 'scheidsrechter'])] as never }, overrideAccess: true })
  }
  const o = await payload.create({ collection: 'officials', data: { name: naam, type: 'scheidsrechter', user: account ? Number(account.id) : null }, overrideAccess: true })
  await opLoopbaan(payload, Number(o.id), () => ({ gestart: nu.toISOString(), club: relId(speler?.club) ?? (Number(v.club) || null) }))
  if (account) await meld(payload, [Number(account.id)], { titel: '🎓 Je start de opleiding scheidsrechter', tekst: 'Volg je stappen in je portaal.', url: '/scheidsrechter/portaal?tab=dossier' }).catch(() => 0)
  return { ok: true, id: Number(o.id) }
}

/** De boete voor een club zonder actieve scheidsrechter (RVIO art. 23.3), één keer per seizoen. */
async function boete(payload: Payload, v: Record<string, unknown>, nu: Date): Promise<{ ok: true } | Fout> {
  const club = Number(v.club)
  const bedrag = Math.round(Number(String(v.bedrag ?? '').replace(',', '.')) * 100) / 100
  if (!(club > 0)) return fout(400, 'Kies de club.')
  if (!(bedrag > 0 && bedrag <= 10_000)) return fout(400, 'Vul het bedrag in.')
  return withDbLock(payload, 'loopbaan', -club, async () => {
    const tekst = boeteTekst(seizoenStartJaar(nu))
    const al = await payload.count({ collection: 'boetes', where: { and: [{ club: { equals: club } }, { omschrijving: { equals: tekst } }] }, overrideAccess: true })
    if (al.totalDocs) return fout(409, 'Die boete kreeg de club dit seizoen al.')
    const r = await boeteManueel(payload, { club, omschrijving: tekst, bedrag })
    return r.ok ? { ok: true as const } : fout(r.status, r.error)
  })
}
