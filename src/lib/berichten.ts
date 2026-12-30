import type { Payload, Where } from 'payload'

import { hasRole, isFederationLevel, isLid, userClubId, userPlayerId } from './access'
import { withLock } from './async-mutex'
import { clubFunctiesVan, functieTeamIds } from './club-functies'
import { EMOJI } from './bericht-emoji'
import { fotoBewaren, fotoLezen, fotoWissen } from './bericht-foto'
import { dateStrBE } from './datetime'
import { withDbLock } from './db-lock'
import { HELPT, leesHelpt, type Helpt } from './helpen'
import { IN_PLOEG } from './indeling'
import { clubStaf, federatieAccounts, meld, meldEenmalig, relId } from './meldingen'
import { kinderIds } from './ouders'
import { sendPushToUsers } from './push'
import { reeksNaam } from './reeksen'
import { leeftijd } from './registratie'
import { rateLimit } from './sse-hub'
import { magScheidsrechtersVerdelen, SR_FUNCTIE, srVerantwoordelijken } from './sr-toegang'
import { eigenSpelers, komende, ploegenVan } from './wie-komt'

// Berichten binnen het platform. De sleutel zegt wat voor gesprek het is:
//   allen             iedereen; enkel de federatie schrijft
//   federatie         het comité
//   clubs             het comité en de staf van alle clubs
//   scheids           alle scheidsrechters en wie hen verdeelt
//   club:3            iedereen van een club, ook wie ze zelf koos; de staf en de coaches schrijven
//   staf:3            de staf, coaches en trainers van een club
//   ploeg:12          spelers, coaches en de ouders van de minderjarige spelers
//   tussen:12-40      de begeleiding van twee ploegen
//   helpt:3:bar       wie in een club aan de bar (of iets anders) wil helpen, en de staf
//   direct:5-9        twee personen
//   groep:…           een eigen groep
// Bij alles behalve direct en groep volgt wie erbij hoort uit de rechten van nu: wie van ploeg verandert of
// zijn rol kwijt is, ziet het gesprek meteen niet meer.
//
// Kinderen: een minderjarige staat nooit alleen in een persoonlijk gesprek of eigen groep. Zijn ouder zit er
// altijd bij; is er geen ouder gekoppeld, dan kan het gesprek niet. Buiten zijn club vindt niemand hem, en hij
// vindt enkel mensen van zijn eigen club.
//
// Een club kiezen kan iedereen. Wie enkel dat deed (geen ledenfiche, geen functie), leest mee met zijn club en met
// Iedereen, maar zoekt en schrijft niemand persoonlijk, en is zelf ook niet te vinden: we weten niet wie hij is, ook niet
// of hij minderjarig is.

export type Fout = { ok: false; status: number; error: string }
const fout = (status: number, error: string): Fout => ({ ok: false, status, error })
type Ik = { id?: unknown }

export type Soort = 'allen' | 'federatie' | 'clubs' | 'scheids' | 'club' | 'staf' | 'ploeg' | 'tussen' | 'helpt' | 'direct' | 'groep'
export type Persoon = { id: number; naam: string; rol: string; online: boolean; kind: boolean }
export type Gesprek = { sleutel: string; soort: Soort; titel: string; /** Mag ik hier schrijven, of lees ik mee? */ schrijven: boolean; laatste: { tekst: string; wie: string; op: string } | null; nieuw: boolean; gedempt: boolean; online: boolean }
export type Bericht = {
  id: number
  wie: number | null
  naam: string
  tekst: string
  op: string
  weg: boolean
  belangrijk: boolean
  /** Bij een belangrijk bericht: tikte ik al "Gelezen"? */
  gelezen: boolean
  foto: boolean
  emoji: { e: string; n: number; ik: boolean }[]
  poll: { opties: { tekst: string; n: number }[]; mijn: number | null } | null
}

export const soortVan = (sleutel: string): Soort => sleutel.split(':')[0] as Soort
const PERSOONLIJK = new Set<Soort>(['direct', 'groep'])
const ONLINE_MS = 3.5 * 60_000
const MAX_TEKST = 2000

// ── Personen ─────────────────────────────────────────────────────────────────────────────────────────

type U = { id: number; name?: string | null; email?: string | null; roles?: unknown; club?: unknown; player?: unknown; kinderen?: unknown; clubFuncties?: unknown; functieTeams?: unknown }
/** `in` met een lege lijst is voor de databank ongeldig: dan vindt dit niemand. */
const idIn = (ids: number[]): Where => ({ id: { in: ids.length ? ids : [-1] } })
const VELDEN = { name: true, email: true, roles: true, club: true, player: true, kinderen: true, clubFuncties: true, functieTeams: true } as const

const leidtIets = (u: unknown) => clubFunctiesVan(u).some((f) => f === 'coach' || f === 'trainer' || f === 'jeugdverantwoordelijke')
const isStaf = (u: unknown) => hasRole(u, 'club-beheerder', 'club-medewerker') && userClubId(u) != null
// Niet hasRole: een admin erft de rol, maar is daarom nog geen scheidsrechter.
const fluit = (u: unknown) => Array.isArray((u as U).roles) && ((u as U).roles as string[]).includes('scheidsrechter')

/** Is bekend wie hij is (functie, ledenfiche, kind)? Enkel dan kan je hem persoonlijk schrijven. */
export const heeftPlaats = (u: unknown): boolean => u != null && (isFederationLevel(u) || isStaf(u) || leidtIets(u) || fluit(u) || eigenSpelers(u).length > 0)
/** Wie enkel de scheidsrechters verdeelt (een losse functie, geen rol), hoort er ook bij. */
const verdelers = async (payload: Payload): Promise<Set<number>> =>
  new Set((await payload.find({ collection: 'function-grants', where: { functie: { equals: SR_FUNCTIE } }, depth: 0, limit: 200, overrideAccess: true })).docs.map((g) => relId(g.user)).filter((x): x is number => x != null))
/** Schrijft en zoekt ook personen: comité, clubstaf, coach, scheidsrechter en wie hen verdeelt, speler of ouder. */
export const schrijftPersonen = async (payload: Payload, u: unknown): Promise<boolean> => u != null && (heeftPlaats(u) || (await verdelers(payload)).has(relId((u as Ik).id) ?? -1))
/** Heeft hier een plaats: iedereen hierboven, en wie lid is van een club. Een losse supporter niet. */
export const hoortErbij = async (payload: Payload, u: unknown): Promise<boolean> => u != null && (isLid(u) || (await schrijftPersonen(payload, u)))
/** Speelt echt bij een ploeg: een gewoon lid hoort bij de club, niet bij het ploeggesprek. */
const SPEELT: Where[] = [{ actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }, ...IN_PLOEG]
const VINDBAAR: Where[] = [
  ...['admin', 'federatie', 'club-beheerder', 'club-medewerker', 'scheidsrechter'].map((r): Where => ({ roles: { contains: r } })),
  ...['coach', 'trainer', 'jeugdverantwoordelijke'].map((f): Where => ({ clubFuncties: { contains: f } })),
  { player: { exists: true } },
  { kinderen: { exists: true } },
]
const vindbaar = async (payload: Payload): Promise<Where> => ({ or: [...VINDBAAR, idIn([...(await verdelers(payload))])] })
const LID: Where = { club: { exists: true } }

function rol(u: Mens): string {
  if (u.enkelLid) return 'Lid'
  if (isFederationLevel(u)) return 'Federatie'
  if (hasRole(u, 'club-beheerder') && userClubId(u) != null) return 'Clubbeheerder'
  if (isStaf(u)) return 'Clubstaf'
  const f = clubFunctiesVan(u)
  if (f.includes('coach')) return 'Coach'
  if (f.includes('trainer')) return 'Trainer'
  if (f.includes('jeugdverantwoordelijke')) return 'Jeugdverantwoordelijke'
  if (fluit(u)) return 'Scheidsrechter'
  if (userPlayerId(u) != null) return 'Speler'
  return kinderIds(u).length ? 'Ouder' : 'Scheidsrechters'
}

/** `clubs`: waar hij echt bij hoort, volgens zijn functie of een ledenfiche. De club die iemand zelf koos, telt hier niet. */
type Mens = U & { kind: boolean; enkelLid: boolean; clubs: Set<number>; /** Waar hij speelt, leidt of een kind heeft. */ ploegen: Set<number> }

async function mensen(payload: Payload, where: Where, limit = 5000): Promise<Mens[]> {
  const [res, extra] = await Promise.all([payload.find({ collection: 'users', where, select: VELDEN, sort: 'name', depth: 0, limit, pagination: false, overrideAccess: true }), verdelers(payload)])
  const plaats = (u: U) => heeftPlaats(u) || extra.has(Number(u.id))
  const lijst = (res.docs as unknown as U[]).filter((u) => plaats(u) || isLid(u))
  const spelers = [...new Set(lijst.flatMap(eigenSpelers))]
  const dossiers = spelers.length ? await payload.find({ collection: 'players', where: { id: { in: spelers } }, select: { birthDate: true, team: true, soortLid: true }, depth: 0, limit: spelers.length, pagination: false, overrideAccess: true }) : { docs: [] }
  const jaar = new Map(dossiers.docs.map((p) => [Number(p.id), leeftijd(p.birthDate)]))
  const clubVan = new Map((await ploegenMetId(payload, [...new Set(dossiers.docs.map((p) => relId(p.team)).filter((x): x is number => x != null))])).map((t) => [Number(t.id), relId(t.club)]))
  const clubVanSpeler = new Map(dossiers.docs.map((p) => [Number(p.id), clubVan.get(relId(p.team) ?? -1) ?? null]))
  const ploegVanSpeler = new Map(dossiers.docs.filter((p) => p.soortLid !== 'lid').map((p) => [Number(p.id), relId(p.team)]))
  return lijst.map((u) => {
    const s = relId(u.player)
    const j = s == null ? null : (jaar.get(s) ?? null)
    // Geen geboortedatum gekend: dan rekenen we iemand als kind, tenzij hij duidelijk een volwassen rol heeft.
    const groot = isFederationLevel(u) || isStaf(u) || fluit(u) || kinderIds(u).length > 0
    const clubs = [isStaf(u) || leidtIets(u) ? relId(u.club) : null, ...eigenSpelers(u).map((x) => clubVanSpeler.get(x) ?? null)]
    return { ...u, id: Number(u.id), kind: s != null && (j == null ? !groot : j < 18), enkelLid: !plaats(u), clubs: new Set(clubs.filter((x): x is number => x != null)), ploegen: new Set([...eigenSpelers(u).map((x) => ploegVanSpeler.get(x)), ...[...functieTeamIds(u)].map(Number)].filter((x): x is number => x != null)) }
  })
}
const mens = async (payload: Payload, id: number) => (await mensen(payload, { id: { equals: id } }, 1))[0] ?? null
const naamVan = (u: Pick<U, 'name'> | null | undefined) => String(u?.name || 'Iemand')

/** Mag ik deze persoon zien en aanschrijven? Een kind enkel binnen de eigen club, en omgekeerd. */
function ziet(ik: Mens, u: Mens): boolean {
  if (ik.id === u.id || ik.enkelLid || u.enkelLid) return false
  const zelfde = [...ik.clubs].some((c) => u.clubs.has(c))
  const familie = kinderIds(ik).includes(relId(u.player) ?? -1) || kinderIds(u).includes(relId(ik.player) ?? -1)
  if (ik.kind) return zelfde || familie
  return !u.kind || zelfde || familie || isFederationLevel(ik)
}

// ── Online ───────────────────────────────────────────────────────────────────────────────────────────

async function wieOnline(payload: Payload, nu = Date.now()): Promise<Set<number>> {
  const res = await payload.find({ collection: 'chat-aanwezig', where: { and: [{ op: { greater_than: new Date(nu - ONLINE_MS).toISOString() } }, { stil: { not_equals: true } }] }, select: { user: true }, depth: 0, limit: 5000, pagination: false, overrideAccess: true })
  return new Set(res.docs.map((d) => relId(d.user)).filter((x): x is number => x != null))
}

const laatstGeschreven = new Map<number, number>()

/** Een teken van leven. Schrijft hoogstens om de twee minuten naar de databank. */
export async function leef(payload: Payload, userId: number, stil?: boolean, nu = Date.now()): Promise<void> {
  if (stil === undefined && nu - (laatstGeschreven.get(userId) ?? 0) < 110_000) return
  laatstGeschreven.set(userId, nu)
  const data = { op: new Date(nu).toISOString(), ...(stil === undefined ? {} : { stil }) }
  const werkBij = async () => (await payload.update({ collection: 'chat-aanwezig', where: { user: { equals: userId } }, data, depth: 0, overrideAccess: true })).docs.length > 0
  if (await werkBij()) return
  try {
    await payload.create({ collection: 'chat-aanwezig', data: { user: userId, ...data }, depth: 0, overrideAccess: true })
  } catch (err) {
    if (!(await werkBij())) throw err
  }
}

// ── Welke gesprekken zijn er voor mij? ───────────────────────────────────────────────────────────────

type Kanaal = { titel: string; schrijven: boolean; /** Kijkt mee als clubstaf, zonder er zelf bij te horen: geen meldingen. */ mee: boolean; /** Mag andermans bericht weghalen. */ baas: boolean }
type Ploeg = { id: number; name?: unknown; club?: unknown; reeks?: string | null }
const ploegNaam = (t: Ploeg | undefined) => (t ? [String(t.name ?? ''), t.reeks ? reeksNaam(t.reeks) : ''].filter(Boolean).join(' · ') : 'Ploeg')
/** Binnen de eigen club heten ploegen vaak hetzelfde: daar zegt de reeks genoeg. */
const reeksOf = (t: Ploeg) => (t.reeks ? reeksNaam(t.reeks) : String(t.name ?? 'Ploeg'))

const ploegenMetId = async (payload: Payload, ids: number[]) =>
  ids.length ? ((await payload.find({ collection: 'teams', where: { id: { in: ids } }, select: { name: true, club: true, reeks: true }, depth: 0, limit: ids.length, pagination: false, overrideAccess: true })).docs as unknown as Ploeg[]) : []

const helpers = async (payload: Payload, club: number) =>
  (await payload.find({ collection: 'players', where: { and: [{ 'team.club': { equals: club } }, { helpt: { exists: true } }, { actief: { not_equals: false } }] }, select: { helpt: true }, depth: 0, limit: 2000, pagination: false, overrideAccess: true })).docs

type Wereld = { kanalen: Map<string, Kanaal>; leidt: Ploeg[] }

async function wereld(payload: Payload, ik: unknown): Promise<Wereld> {
  const kanalen = new Map<string, Kanaal>()
  if (!(await hoortErbij(payload, ik))) return { kanalen, leidt: [] }
  const fed = isFederationLevel(ik)
  const staf = isStaf(ik)
  const zet = (k: string, titel: string, o: Partial<Kanaal> = {}) => kanalen.set(k, { titel, schrijven: true, mee: false, baas: false, ...o })
  const eigen = eigenSpelers(ik)
  const [verdeelt, geleid, spelers] = await Promise.all([
    fed ? true : magScheidsrechtersVerdelen(payload, ik),
    // De federatie leidt volgens de rechten elke ploeg van haar club; hier telt enkel wie er echt bij hoort.
    staf || leidtIets(ik) ? ploegenVan(payload, ik) : [],
    eigen.length ? payload.find({ collection: 'players', where: { and: [{ id: { in: eigen } }, { actief: { not_equals: false } }] }, select: { team: true, soortLid: true, helpt: true }, depth: 0, limit: 50, overrideAccess: true }).then((r) => r.docs) : [],
  ])
  const speelt = spelers.filter((p) => p.soortLid !== 'lid').map((p) => relId(p.team)).filter((x): x is number => x != null)
  const vanLeden = await ploegenMetId(payload, [...new Set(spelers.map((p) => relId(p.team)).filter((x): x is number => x != null))])
  const erbij = vanLeden.filter((t) => speelt.includes(Number(t.id)) && !geleid.some((g) => Number(g.id) === Number(t.id)))
  const clubs = new Set([...(staf || leidtIets(ik) || isLid(ik) ? [relId(userClubId(ik))] : []), ...vanLeden.map((t) => relId(t.club))].filter((x): x is number => x != null))
  const clubNaam = new Map(clubs.size ? (await payload.find({ collection: 'clubs', where: { id: { in: [...clubs] } }, select: { name: true }, depth: 0, limit: clubs.size, overrideAccess: true })).docs.map((c) => [Number(c.id), String(c.name)]) : [])

  zet('allen', 'Iedereen', { schrijven: fed, baas: fed })
  if (fed) zet('federatie', 'Federatie')
  if (fed || staf) zet('clubs', 'Alle clubs', { baas: fed })
  if (verdeelt || fluit(ik)) zet('scheids', 'Scheidsrechters', { baas: verdeelt })
  const mijnClub = relId(userClubId(ik))
  for (const c of clubs) {
    const hier = c === mijnClub && (staf || leidtIets(ik))
    zet(`club:${c}`, clubNaam.get(c) ?? 'Mijn club', { schrijven: hier, baas: c === mijnClub && staf })
    if (hier) zet(`staf:${c}`, `Staf ${clubNaam.get(c) ?? ''}`.trim(), { baas: staf })
  }
  // De helpers van een club: elk soort hulp waarvoor zich iemand opgaf, is een gesprek.
  const hulp = new Map<number, Set<Helpt>>()
  const noteer = (c: number | null, h: unknown) => {
    if (c != null) hulp.set(c, new Set([...(hulp.get(c) ?? []), ...leesHelpt(h)]))
  }
  const clubVanPloeg = new Map(vanLeden.map((t) => [Number(t.id), relId(t.club)]))
  for (const p of spelers) noteer(clubVanPloeg.get(relId(p.team) ?? -1) ?? null, p.helpt)
  if (staf) for (const p of await helpers(payload, mijnClub!)) noteer(mijnClub, p.helpt)
  for (const [c, soorten] of hulp) for (const h of soorten) zet(`helpt:${c}:${h}`, `Helpers ${HELPT[h].toLowerCase()}`, { baas: staf && c === mijnClub })
  const mijn = functieTeamIds(ik)
  for (const t of geleid as Ploeg[]) zet(`ploeg:${t.id}`, reeksOf(t), { baas: true, mee: !mijn.has(String(t.id)) && !speelt.includes(Number(t.id)) })
  for (const t of erbij) zet(`ploeg:${t.id}`, reeksOf(t))
  return { kanalen, leidt: geleid as Ploeg[] }
}

type Doc = { id: number; sleutel: string; naam?: string | null; ploegA?: number | null; ploegB?: number | null; laatste?: number | null; enkelLezen?: boolean | null; updatedAt: string }
type Rij = { id: number; chat: unknown; user: unknown; lid?: boolean | null; gelezen?: number | null; gedempt?: boolean | null; blok?: boolean | null }

const docVan = async (payload: Payload, sleutel: string) => ((await payload.find({ collection: 'chats', where: { sleutel: { equals: sleutel } }, depth: 0, limit: 1, overrideAccess: true })).docs[0] as unknown as Doc | undefined) ?? null
const rijenVan = async (payload: Payload, where: Where) => (await payload.find({ collection: 'chat-leden', where, depth: 0, limit: 5000, pagination: false, overrideAccess: true })).docs as unknown as Rij[]

async function zorgDoc(payload: Payload, sleutel: string, extra: Partial<Doc> = {}): Promise<Doc> {
  const al = await docVan(payload, sleutel)
  if (al) return al
  try {
    return (await payload.create({ collection: 'chats', data: { sleutel, ...extra }, depth: 0, overrideAccess: true })) as unknown as Doc
  } catch (err) {
    const nu = await docVan(payload, sleutel)
    if (!nu) throw err
    return nu
  }
}

async function zetRij(payload: Payload, chat: number, user: number, data: Partial<Pick<Rij, 'lid' | 'gelezen' | 'gedempt' | 'blok'>>): Promise<void> {
  const sleutel = `${chat}|${user}`
  const werkBij = async () => (await payload.update({ collection: 'chat-leden', where: { sleutel: { equals: sleutel } }, data, depth: 0, overrideAccess: true })).docs.length > 0
  if (await werkBij()) return
  try {
    await payload.create({ collection: 'chat-leden', data: { chat, user, sleutel, ...data }, depth: 0, overrideAccess: true })
  } catch (err) {
    if (!(await werkBij())) throw err
  }
}

const tussenPloegen = (sleutel: string): [number, number] | null => {
  const m = /^tussen:(\d+)-(\d+)$/.exec(sleutel)
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** Een gesprek waar ik bij hoor, of null: bestaat niet en mag niet zijn van buiten hetzelfde. */
async function mijnGesprek(payload: Payload, ik: Ik, sleutel: string): Promise<{ kanaal: Kanaal; doc: Doc | null; rij: Rij | null } | null> {
  const mij = relId(ik.id)
  if (mij == null || typeof sleutel !== 'string' || sleutel.length > 60) return null
  const soort = soortVan(sleutel)
  const doc = await docVan(payload, sleutel)
  const rij = doc ? ((await rijenVan(payload, { sleutel: { equals: `${doc.id}|${mij}` } }))[0] ?? null) : null
  if (PERSOONLIJK.has(soort)) return doc && rij?.lid && (await schrijftPersonen(payload, ik)) ? { kanaal: { titel: doc.naam ?? '', schrijven: true, mee: false, baas: false }, doc, rij } : null
  const w = await wereld(payload, ik)
  if (soort === 'tussen') {
    const p = tussenPloegen(sleutel)
    if (!p || !doc || !w.leidt.some((t) => p.includes(Number(t.id)))) return null
    const namen = new Map((await ploegenMetId(payload, p)).map((t) => [Number(t.id), ploegNaam(t)]))
    return { kanaal: { titel: p.map((x) => namen.get(x) ?? 'Ploeg').join(' ↔ '), schrijven: true, baas: false, mee: false }, doc, rij }
  }
  const kanaal = w.kanalen.get(sleutel)
  if (!kanaal) return null
  return { kanaal: doc?.enkelLezen && !kanaal.baas ? { ...kanaal, schrijven: false } : kanaal, doc, rij }
}

// ── Wie hoort bij een gesprek? ───────────────────────────────────────────────────────────────────────

const STAFROL: Where[] = [{ roles: { contains: 'club-beheerder' } }, { roles: { contains: 'club-medewerker' } }]

/** De coaches en trainers van een ploeg; heeft ze er geen met een account, dan de clubstaf. */
async function begeleiding(payload: Payload, team: number): Promise<number[]> {
  const res = await payload.find({ collection: 'users', where: { and: [{ functieTeams: { in: [team] } }, { or: [{ clubFuncties: { contains: 'coach' } }, { clubFuncties: { contains: 'trainer' } }] }] }, select: { club: true }, depth: 0, limit: 50, overrideAccess: true })
  if (res.docs.length) return res.docs.map((u) => Number(u.id))
  const t = await payload.findByID({ collection: 'teams', id: team, depth: 0, disableErrors: true, overrideAccess: true })
  return clubStaf(payload, relId(t?.club), 'wedstrijden')
}

async function spelersEnOuders(payload: Payload, where: Where): Promise<Where[]> {
  const res = await payload.find({ collection: 'players', where: { and: [where, { actief: { not_equals: false } }] }, select: { birthDate: true }, depth: 0, limit: 3000, pagination: false, overrideAccess: true })
  const alle = res.docs.map((p) => Number(p.id))
  const jong = res.docs.filter((p) => (leeftijd(p.birthDate) ?? 0) < 18).map((p) => Number(p.id))
  return [...(alle.length ? [{ player: { in: alle } }] : []), ...(jong.length ? [{ kinderen: { in: jong } }] : [])]
}

async function leden(payload: Payload, sleutel: string, doc: Doc | null): Promise<{ mensen: Mens[]; mee: Set<number> }> {
  const soort = soortVan(sleutel)
  const id = Number(sleutel.split(':')[1])
  const mee = new Set<number>()
  const van = async (where: Where) => ({ mensen: await mensen(payload, where), mee })
  switch (soort) {
    case 'allen':
      return van({ or: [await vindbaar(payload), LID] })
    case 'federatie':
      return van({ or: [{ roles: { contains: 'admin' } }, { roles: { contains: 'federatie' } }] })
    case 'clubs':
      return van({ or: [{ roles: { contains: 'admin' } }, { roles: { contains: 'federatie' } }, { and: [{ club: { exists: true } }, { or: STAFROL }] }] })
    case 'scheids':
      return van({ or: [{ roles: { contains: 'scheidsrechter' } }, idIn(await srVerantwoordelijken(payload))] })
    case 'staf':
      return van({ and: [{ club: { equals: id } }, { or: [...STAFROL, ...VINDBAAR.filter((w) => 'clubFuncties' in w)] }] })
    case 'club':
      return van({ or: [{ and: [{ club: { equals: id } }, { or: [...STAFROL, ...VINDBAAR.filter((w) => 'clubFuncties' in w), LID] }] }, ...(await spelersEnOuders(payload, { 'team.club': { equals: id } }))] })
    case 'ploeg': {
      const t = await payload.findByID({ collection: 'teams', id, depth: 0, disableErrors: true, overrideAccess: true })
      const [kern, staf] = await Promise.all([
        mensen(payload, { or: [...(await spelersEnOuders(payload, { and: [{ team: { equals: id } }, ...SPEELT] })), { functieTeams: { in: [id] } }] }),
        mensen(payload, { and: [{ club: { equals: relId(t?.club) ?? -1 } }, { or: STAFROL }] }),
      ])
      const erin = new Set(kern.map((u) => u.id))
      const kijkers = staf.filter((u) => !erin.has(u.id))
      for (const u of kijkers) mee.add(u.id)
      return { mensen: [...kern, ...kijkers], mee }
    }
    case 'helpt': {
      const soortHulp = sleutel.split(':')[2] as Helpt
      const wieHelpt = (await helpers(payload, id)).filter((p) => leesHelpt(p.helpt).includes(soortHulp)).map((p) => Number(p.id))
      return van({ or: [{ and: [{ club: { equals: id } }, { or: STAFROL }] }, ...(wieHelpt.length ? [{ player: { in: wieHelpt } }, { kinderen: { in: wieHelpt } }] : [])] })
    }
    case 'tussen': {
      const p = tussenPloegen(sleutel)
      return van(idIn(p ? [...(await begeleiding(payload, p[0])), ...(await begeleiding(payload, p[1]))] : []))
    }
    default: {
      const rijen = doc ? await rijenVan(payload, { and: [{ chat: { equals: doc.id } }, { lid: { equals: true } }] }) : []
      return van(idIn(rijen.map((r) => relId(r.user)).filter((x): x is number => x != null)))
    }
  }
}

/** Zit er een minderjarige bij, dan ook zijn ouder. Geeft wie er nog bij moet, of waarom het niet kan. */
async function metOuders(payload: Payload, groep: Mens[]): Promise<{ ok: true; erbij: number[] } | Fout> {
  const erbij = new Set<number>()
  for (const k of groep.filter((u) => u.kind)) {
    const speler = relId(k.player)!
    const ouders = (await mensen(payload, { kinderen: { in: [speler] } }, 20)).map((o) => o.id)
    // Een gesprek binnen het gezin.
    if (groep.every((u) => u.id === k.id || ouders.includes(u.id))) continue
    if (!ouders.length) return fout(409, `${naamVan(k)} is minderjarig en heeft hier nog geen ouder. Gebruik het ploeggesprek.`)
    for (const o of ouders) if (!groep.some((u) => u.id === o)) erbij.add(o)
  }
  return { ok: true, erbij: [...erbij] }
}

// ── Lezen ────────────────────────────────────────────────────────────────────────────────────────────

const kortTekst = (b: { tekst?: string | null; weg?: boolean | null; foto?: string | null; poll?: unknown }) => {
  if (b.weg) return 'Bericht verwijderd'
  const t = String(b.tekst ?? '').replace(/\s+/g, ' ').slice(0, 90)
  return b.poll ? `📊 ${t}` : b.foto ? `📷 ${t || 'Foto'}` : t
}

export async function overzicht(payload: Payload, ik: Ik): Promise<Gesprek[]> {
  const mij = relId(ik.id)
  if (mij == null || !(await hoortErbij(payload, ik))) return []
  const [w, rijen, personen] = await Promise.all([wereld(payload, ik), rijenVan(payload, { user: { equals: mij } }), schrijftPersonen(payload, ik)])
  const eigenIds = rijen.filter((r) => personen && r.lid).map((r) => relId(r.chat)).filter((x): x is number => x != null)
  const leid = w.leidt.map((t) => Number(t.id))
  const res = await payload.find({
    collection: 'chats',
    where: { or: [{ sleutel: { in: [...w.kanalen.keys()] } }, ...(eigenIds.length ? [{ id: { in: eigenIds } }] : []), ...(leid.length ? [{ ploegA: { in: leid } }, { ploegB: { in: leid } }] : [])] },
    depth: 0,
    limit: 500,
    pagination: false,
    overrideAccess: true,
  })
  const docs = res.docs as unknown as Doc[]
  const laatsteIds = docs.map((d) => d.laatste).filter((x): x is number => x != null)
  const directe = docs.filter((d) => PERSOONLIJK.has(soortVan(d.sleutel))).map((d) => d.id)
  const ploegIds = [...new Set(docs.flatMap((d) => tussenPloegen(d.sleutel) ?? []))]
  const [berichten, deelnemers, ploegen, online] = await Promise.all([
    laatsteIds.length ? payload.find({ collection: 'chat-berichten', where: { id: { in: laatsteIds } }, depth: 0, limit: laatsteIds.length, pagination: false, overrideAccess: true }).then((r) => r.docs) : [],
    directe.length ? rijenVan(payload, { and: [{ chat: { in: directe } }, { lid: { equals: true } }] }) : [],
    ploegenMetId(payload, ploegIds),
    wieOnline(payload),
  ])
  const wie = [...new Set([...berichten.map((b) => relId(b.user)), ...deelnemers.map((r) => relId(r.user))].filter((x): x is number => x != null))]
  const namen = new Map(wie.length ? (await payload.find({ collection: 'users', where: { id: { in: wie } }, select: { name: true }, depth: 0, limit: wie.length, pagination: false, overrideAccess: true })).docs.map((u) => [Number(u.id), naamVan(u)]) : [])
  const bericht = new Map(berichten.map((b) => [Number(b.id), b]))
  const ploeg = new Map(ploegen.map((t) => [Number(t.id), ploegNaam(t)]))
  const rijVan = new Map(rijen.map((r) => [relId(r.chat), r]))
  const docVanSleutel = new Map(docs.map((d) => [d.sleutel, d]))

  const maak = (sleutel: string, titel: string, k: Pick<Kanaal, 'mee' | 'schrijven' | 'baas'>): Gesprek => {
    const { mee } = k
    const d = docVanSleutel.get(sleutel)
    const b = d?.laatste != null ? bericht.get(d.laatste) : undefined
    const r = d ? rijVan.get(d.id) : undefined
    const van = relId(b?.user)
    const anderen = d && soortVan(sleutel) === 'direct' ? deelnemers.filter((x) => relId(x.chat) === d.id && relId(x.user) !== mij).map((x) => relId(x.user)!) : []
    return {
      sleutel,
      soort: soortVan(sleutel),
      titel,
      schrijven: k.schrijven && (k.baas || !d?.enkelLezen),
      laatste: b ? { tekst: kortTekst(b), wie: van === mij ? 'Jij' : (namen.get(van ?? -1) ?? 'Vertrokken'), op: String(b.createdAt) } : null,
      nieuw: b != null && van !== mij && !mee && !r?.gedempt && Number(b.id) > (r?.gelezen ?? 0),
      gedempt: Boolean(r?.gedempt),
      online: anderen.some((x) => online.has(x)),
    }
  }
  const uit = [...w.kanalen.entries()].map(([k, v]) => maak(k, v.titel, v))
  for (const d of docs) {
    if (w.kanalen.has(d.sleutel)) continue
    const p = tussenPloegen(d.sleutel)
    const anderen = deelnemers.filter((x) => relId(x.chat) === d.id && relId(x.user) !== mij).map((x) => namen.get(relId(x.user) ?? -1) ?? 'Iemand')
    uit.push(maak(d.sleutel, p ? p.map((x) => ploeg.get(x) ?? 'Ploeg').join(' ↔ ') : d.naam || anderen.join(', ') || 'Gesprek', { mee: false, schrijven: true, baas: false }))
  }
  return uit.sort((a, b) => (b.laatste?.op ?? '').localeCompare(a.laatste?.op ?? ''))
}

/** Hoeveel gesprekken hebben iets nieuws? Voor het bolletje bovenaan. */
export const ongelezen = async (payload: Payload, ik: Ik) => (await overzicht(payload, ik)).filter((g) => g.nieuw).length

export type GesprekOpen = { sleutel: string; soort: Soort; titel: string; schrijven: boolean; /** Op enkel lezen gezet door wie het gesprek leidt. */ slot: boolean; baas: boolean; gedempt: boolean; blok: boolean; aantal: number; leden: Persoon[]; berichten: Bericht[]; meer: boolean }
const PAGINA = 40

export async function openGesprek(payload: Payload, ik: Ik, sleutel: string, voor?: number | null): Promise<GesprekOpen | null> {
  const g = await mijnGesprek(payload, ik, sleutel)
  const mij = relId(ik.id)
  if (!g || mij == null) return null
  const [wie, online, res] = await Promise.all([
    leden(payload, sleutel, g.doc),
    wieOnline(payload),
    g.doc ? payload.find({ collection: 'chat-berichten', where: { and: [{ chat: { equals: g.doc.id } }, ...(voor ? [{ id: { less_than: voor } }] : [])] }, sort: '-id', depth: 0, limit: PAGINA + 1, pagination: false, overrideAccess: true }).then((r) => r.docs) : [],
  ])
  const namen = new Map(wie.mensen.map((u) => [u.id, naamVan(u)]))
  // Wie intussen vertrok uit het gesprek, houdt zijn naam bij zijn oude berichten.
  const mist = [...new Set(res.map((b) => relId(b.user)).filter((x): x is number => x != null && !namen.has(x)))]
  if (mist.length) for (const u of (await payload.find({ collection: 'users', where: { id: { in: mist } }, select: { name: true }, depth: 0, limit: mist.length, overrideAccess: true })).docs) namen.set(Number(u.id), naamVan(u))
  const reacties = await reactiesVan(payload, res.map((b) => Number(b.id)))
  const soort = soortVan(sleutel)
  // In een groot gesprek zie je hoeveel mensen er zijn, niet wie: anders leest elk lid de hele ledenlijst.
  const metNamen = soort !== 'allen' && !(soort === 'club' && !g.kanaal.schrijven)
  const anderen = wie.mensen.filter((u) => u.id !== mij)
  return {
    sleutel,
    soort,
    titel: g.kanaal.titel || anderen.map(naamVan).join(', ') || 'Gesprek',
    schrijven: g.kanaal.schrijven,
    slot: Boolean(g.doc?.enkelLezen),
    baas: g.kanaal.baas,
    gedempt: Boolean(g.rij?.gedempt),
    blok: Boolean(g.rij?.blok),
    aantal: wie.mensen.length,
    leden: metNamen ? wie.mensen.slice(0, 300).map((u) => ({ id: u.id, naam: naamVan(u), rol: rol(u), online: online.has(u.id), kind: u.kind })) : [],
    berichten: res
      .slice(0, PAGINA)
      .reverse()
      .map((b) => {
        const hier = b.weg ? [] : reacties.filter((r) => relId(r.bericht) === Number(b.id))
        const mijn = (s: string) => hier.find((r) => r.soort === s && relId(r.user) === mij)?.waarde ?? null
        const opties = b.weg ? [] : leesOpties(b.poll)
        const stem = mijn('stem')
        return {
          id: Number(b.id),
          wie: relId(b.user),
          naam: namen.get(relId(b.user) ?? -1) ?? 'Vertrokken',
          tekst: b.weg ? '' : String(b.tekst ?? ''),
          op: String(b.createdAt),
          weg: Boolean(b.weg),
          belangrijk: Boolean(b.belangrijk) && !b.weg,
          gelezen: relId(b.user) === mij || mijn('gelezen') != null,
          foto: Boolean(b.foto) && !b.weg,
          emoji: EMOJI.map((e) => ({ e, n: hier.filter((r) => r.soort === 'emoji' && r.waarde === e).length, ik: mijn('emoji') === e })).filter((x) => x.n),
          poll: opties.length ? { opties: opties.map((tekst, i) => ({ tekst, n: hier.filter((r) => r.soort === 'stem' && r.waarde === String(i)).length })), mijn: stem == null ? null : Number(stem) } : null,
        }
      }),
    meer: res.length > PAGINA,
  }
}

type Reactie = { bericht: unknown; user: unknown; soort: string; waarde?: string | null }
const reactiesVan = async (payload: Payload, ids: number[]): Promise<Reactie[]> =>
  ids.length ? (await payload.find({ collection: 'chat-reacties', where: { bericht: { in: ids } }, depth: 0, limit: 50000, pagination: false, overrideAccess: true })).docs : []
const leesOpties = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.map((x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, 80) : '')).filter(Boolean))].slice(0, 8) : [])

/** Wie las dit bericht? Voor wie het schreef en wie het gesprek leidt. Bij een belangrijk bericht telt enkel wie
 *  zelf "Gelezen" tikte; anders wie het gesprek sindsdien opende. */
export async function wieLas(payload: Payload, ik: Ik, sleutel: string, id: number): Promise<{ gelezen: Persoon[]; niet: Persoon[]; kanHerinneren: boolean } | null> {
  const x = await bericht(payload, ik, sleutel, id)
  if (!x || x.b.weg || (relId(x.b.user) !== relId(ik.id) && !x.g.kanaal.baas)) return null
  const [wie, rijen, reacties, online] = await Promise.all([leden(payload, sleutel, x.doc), rijenVan(payload, { chat: { equals: x.doc.id } }), reactiesVan(payload, [id]), wieOnline(payload)])
  const las = new Set(x.b.belangrijk ? reacties.filter((r) => r.soort === 'gelezen').map((r) => relId(r.user)) : rijen.filter((r) => (r.gelezen ?? 0) >= id).map((r) => relId(r.user)))
  const hier = wie.mensen.filter((u) => u.id !== relId(x.b.user) && !wie.mee.has(u.id)).map((u) => ({ id: u.id, naam: naamVan(u), rol: rol(u), online: online.has(u.id), kind: u.kind }))
  return { gelezen: hier.filter((u) => las.has(u.id)), niet: hier.filter((u) => !las.has(u.id)), kanHerinneren: x.g.kanaal.baas }
}

/** Wie het nog niet las, krijgt hoogstens één herinnering per dag. */
export async function herinnerLezers(payload: Payload, ik: Ik, sleutel: string, id: number): Promise<{ ok: true; verwittigd: number } | Fout> {
  const [w, x] = await Promise.all([wieLas(payload, ik, sleutel, id), bericht(payload, ik, sleutel, id)])
  if (!w || !x) return fout(404, 'Dit bericht is er niet meer.')
  if (!w.kanHerinneren) return fout(403, 'Enkel wie het gesprek leidt, stuurt een herinnering.')
  if (!w.niet.length) return { ok: true, verwittigd: 0 }
  const n = await meldEenmalig(payload, w.niet.map((u) => u.id), { titel: `📌 Nog te lezen: ${x.g.kanaal.titel}`, tekst: kortTekst(x.b), url: `/berichten?g=${encodeURIComponent(sleutel)}`, sleutel: `chat-lees|${id}|${dateStrBE()}` })
  return n ? { ok: true, verwittigd: n } : fout(409, 'Vandaag ging er al een herinnering uit.')
}

export type Belangrijk = { id: number; sleutel: string; titel: string; wie: string; tekst: string; op: string }

/** Belangrijke berichten van de laatste dertig dagen die ik nog niet bevestigde: bovenaan op Start. */
export async function belangrijkVoorMij(payload: Payload, ik: Ik, nu = Date.now()): Promise<Belangrijk[]> {
  const mij = relId(ik.id)
  if (mij == null) return []
  const w = await wereld(payload, ik)
  const sleutels = [...w.kanalen].filter(([, k]) => !k.mee).map(([s]) => s)
  if (!sleutels.length) return []
  const res = await payload.find({ collection: 'chat-berichten', where: { and: [{ belangrijk: { equals: true } }, { weg: { not_equals: true } }, { user: { not_equals: mij } }, { createdAt: { greater_than: new Date(nu - 30 * 86_400_000).toISOString() } }, { 'chat.sleutel': { in: sleutels } }] }, sort: '-id', depth: 1, limit: 30, overrideAccess: true })
  const al = new Set((await reactiesVan(payload, res.docs.map((b) => Number(b.id)))).filter((r) => r.soort === 'gelezen' && relId(r.user) === mij).map((r) => relId(r.bericht)))
  return res.docs
    .filter((b) => !al.has(Number(b.id)))
    .map((b) => {
      const sleutel = String((b.chat as { sleutel?: unknown }).sleutel)
      return { id: Number(b.id), sleutel, titel: w.kanalen.get(sleutel)!.titel, wie: naamVan(b.user as unknown as U | null), tekst: String(b.tekst ?? ''), op: String(b.createdAt) }
    })
}

/** De foto bij een bericht, enkel voor wie bij het gesprek hoort. */
export async function fotoVan(payload: Payload, ik: Ik, sleutel: string, id: number): Promise<Buffer | null> {
  const x = await bericht(payload, ik, sleutel, id)
  return x && !x.b.weg ? fotoLezen(x.b.foto) : null
}

/** Voor de live stream: verandert er iets in het gesprek, dan verandert dit. Zonder rechten: null. */
export async function streamVan(payload: Payload, ik: Ik, sleutel: string): Promise<(() => Promise<unknown>) | null> {
  if (!(await mijnGesprek(payload, ik, sleutel))) return null
  return async () => {
    const d = await docVan(payload, sleutel)
    return { laatste: d?.laatste ?? 0, versie: d?.updatedAt ?? '' }
  }
}

/** `bij`: waar je iemand van kent. Zo staan je ploeg en je club bovenaan. */
export type Vondst = { mensen: (Persoon & { club: string; bij: 'ploeg' | 'club' | 'ander' })[]; ploegen: { id: number; naam: string }[] }

/**
 * Wie je zonder zoeken te zien krijgt om te schrijven: iedereen van je club (je ploeg eerst), wie online is, en voor de
 * federatie en de scheidsrechters hun eigen kring.
 */
async function bekenden(payload: Payload, ik: Mens, online: Set<number>): Promise<Where> {
  const clubs = [...ik.clubs]
  return {
    or: [
      idIn([...online]),
      ...(clubs.length ? [{ and: [{ club: { in: clubs } }, { or: [...STAFROL, ...VINDBAAR.filter((w) => 'clubFuncties' in w)] }] }, ...(await spelersEnOuders(payload, { 'team.club': { in: clubs } }))] : []),
      ...(isFederationLevel(ik) ? [{ roles: { contains: 'federatie' } }, { roles: { contains: 'club-beheerder' } }] : []),
      ...(fluit(ik) || isFederationLevel(ik) ? [{ roles: { contains: 'scheidsrechter' } }, idIn(await srVerantwoordelijken(payload))] : []),
    ],
  }
}

/** Zoeken naar iemand of een ploeg. Zonder zoekwoord: wie nu online is, of met `alle` iedereen die je kent. */
export async function zoek(payload: Payload, user: Ik, q: string, alle = false): Promise<Vondst> {
  const mij = relId(user.id)
  const ik = mij != null ? await mens(payload, mij) : null
  if (!ik || ik.enkelLid) return { mensen: [], ploegen: [] }
  const woord = q.trim().slice(0, 60)
  const online = await wieOnline(payload)
  const where: Where = woord.length >= 2 ? { and: [await vindbaar(payload), { name: { like: woord } }] } : alle ? await bekenden(payload, ik, online) : idIn([...online])
  const w = woord.length >= 2 ? await wereld(payload, ik) : null
  const [lijst, ploegen] = await Promise.all([
    mensen(payload, where, alle ? 3000 : 200),
    w?.leidt.length ? payload.find({ collection: 'teams', where: { and: [{ name: { like: woord } }, { analyseOnly: { not_equals: true } }, { id: { not_in: w.leidt.map((t) => t.id) } }] }, select: { name: true, reeks: true }, sort: 'name', depth: 0, limit: 12, overrideAccess: true }).then((r) => r.docs as unknown as Ploeg[]) : [],
  ])
  const bij = (u: Mens) => ([...ik.ploegen].some((t) => u.ploegen.has(t)) ? 'ploeg' : [...ik.clubs].some((c) => u.clubs.has(c)) ? 'club' : 'ander')
  const zie = lijst.filter((u) => ziet(ik, u)).slice(0, alle ? 1000 : 30)
  const clubs = [...new Set(zie.map((u) => relId(u.club)).filter((x): x is number => x != null))]
  const clubNaam = new Map(clubs.length ? (await payload.find({ collection: 'clubs', where: { id: { in: clubs } }, select: { name: true }, depth: 0, limit: clubs.length, overrideAccess: true })).docs.map((c) => [Number(c.id), String(c.name)]) : [])
  return {
    mensen: zie.map((u) => ({ id: u.id, naam: naamVan(u), rol: rol(u), online: online.has(u.id), kind: u.kind, bij: bij(u), club: clubNaam.get(relId(u.club) ?? -1) ?? '' })),
    ploegen: ploegen.map((t) => ({ id: Number(t.id), naam: ploegNaam(t) })),
  }
}

/** De volgende tegenstanders van de ploegen die ik leid: één tik om hun begeleiding te schrijven. */
export async function tegenstanders(payload: Payload, ik: Ik): Promise<{ id: number; naam: string }[]> {
  if (!leidtIets(ik) && !isStaf(ik)) return []
  const mijn = functieTeamIds(ik)
  const alle = (await ploegenVan(payload, ik)).map((t) => Number(t.id))
  const geleid = mijn.size ? alle.filter((t) => mijn.has(String(t))) : alle
  const uit = new Map<number, string>()
  const hunne = (await komende(payload, geleid, Date.now())).map((m) => [m.homeTeam, m.awayTeam].find((t) => !alle.includes(relId(t) ?? -1)))
  for (const t of await ploegenMetId(payload, [...new Set(hunne.map(relId).filter((x): x is number => x != null))].slice(0, 6))) uit.set(Number(t.id), ploegNaam(t))
  return [...uit].map(([id, naam]) => ({ id, naam }))
}

// ── Doen ─────────────────────────────────────────────────────────────────────────────────────────────

export async function start(payload: Payload, user: Ik, userIds: number[], naam: string): Promise<{ ok: true; sleutel: string } | Fout> {
  const mij = relId(user.id)
  const ik = mij != null ? await mens(payload, mij) : null
  if (!ik || ik.enkelLid) return fout(403, 'Personen schrijven kan zodra je club je ledenfiche aan je account hangt.')
  const ids = [...new Set(userIds)].filter((x) => x !== ik.id)
  if (!ids.length || ids.length > 100) return fout(400, 'Kies wie je wil schrijven.')
  const anderen = (await mensen(payload, { id: { in: ids } }, ids.length)).filter((u) => ziet(ik, u))
  if (anderen.length !== ids.length) return fout(404, 'Die persoon is hier niet te bereiken.')
  const groep = [ik, ...anderen]
  const ouders = await metOuders(payload, groep)
  if (!ouders.ok) return ouders
  const direct = ids.length === 1
  const sleutel = direct ? `direct:${[ik.id, ids[0]].sort((a, b) => a - b).join('-')}` : `groep:${crypto.randomUUID()}`
  if (!(await docVan(payload, sleutel)) && !rateLimit(`chat-start:${ik.id}`, 20, 3_600_000)) return fout(429, 'Je begon net veel nieuwe gesprekken. Probeer het straks opnieuw.')
  const doc = await zorgDoc(payload, sleutel, direct ? {} : { naam: naam.trim().slice(0, 60) || null })
  for (const u of [...groep.map((x) => x.id), ...ouders.erbij]) await zetRij(payload, doc.id, u, { lid: true })
  return { ok: true, sleutel }
}

/** Een lid schrijven vanaf zijn fiche. Is hij minderjarig, dan zijn ouders (en hij, als hij zelf een login heeft). */
export async function startMetLid(payload: Payload, user: Ik, lid: number): Promise<{ ok: true; sleutel: string } | Fout> {
  const p = await payload.findByID({ collection: 'players', id: lid, depth: 0, disableErrors: true, overrideAccess: true })
  if (!p) return fout(404, 'Dit lid bestaat niet.')
  const [zelf, ouders] = await Promise.all([mensen(payload, { player: { equals: lid } }, 1), mensen(payload, { kinderen: { in: [lid] } }, 5)])
  const wie = zelf.length ? zelf : (leeftijd(p.birthDate) ?? 0) < 18 ? ouders : []
  if (!wie.length) return fout(409, `${p.voornaam || p.name} heeft nog geen login.`)
  return start(payload, user, wie.map((u) => u.id), wie.length > 1 ? `Ouders van ${p.voornaam || p.name}` : '')
}

/** Een gesprek tussen de begeleiding van mijn ploeg en die van een andere. */
export async function startTussen(payload: Payload, ik: Ik, ander: number): Promise<{ ok: true; sleutel: string } | Fout> {
  const { leidt } = await wereld(payload, ik)
  if (!leidt.length) return fout(403, 'Enkel wie een ploeg leidt, schrijft naar een andere ploeg.')
  const [t] = await ploegenMetId(payload, [ander])
  if (!t || leidt.some((x) => Number(x.id) === ander)) return fout(404, 'Kies een andere ploeg.')
  const mijn = functieTeamIds(ik)
  const kandidaten = [...leidt].sort((a, b) => Number(mijn.has(String(b.id))) - Number(mijn.has(String(a.id))))
  // Mijn ploeg in dezelfde reeks is wie ertegen speelt.
  const eigen = kandidaten.find((x) => x.reeks === t.reeks) ?? kandidaten[0]
  const [a, b] = [Number(eigen.id), ander].sort((x, y) => x - y)
  const sleutel = `tussen:${a}-${b}`
  await zorgDoc(payload, sleutel, { ploegA: a, ploegB: b })
  return { ok: true, sleutel }
}

export type Extra = { belangrijk?: boolean; poll?: unknown; foto?: ArrayBuffer | null }

export async function stuur(payload: Payload, ik: Ik, sleutel: string, ruw: string, extra: Extra = {}): Promise<{ ok: true; id: number } | Fout> {
  const mij = relId(ik.id)
  const tekst = ruw.replace(/\r\n/g, '\n').trim()
  if ((!tekst && !extra.foto) || mij == null) return fout(400, 'Typ eerst een bericht.')
  if (tekst.length > MAX_TEKST) return fout(400, `Dat is te lang (max ${MAX_TEKST} tekens).`)
  const g = await mijnGesprek(payload, ik, sleutel)
  if (!g) return fout(404, 'Dit gesprek bestaat niet meer.')
  if (!g.kanaal.schrijven) return fout(403, 'Hier kan je enkel lezen.')
  const opties = leesOpties(extra.poll)
  if (extra.poll !== undefined && opties.length < 2) return fout(400, 'Geef minstens twee keuzes.')
  if (extra.belangrijk && !g.kanaal.baas) return fout(403, 'Enkel wie het gesprek leidt, stuurt iets belangrijks.')
  if (!rateLimit(`chat:${mij}`, 30, 60_000)) return fout(429, 'Even rustig: je stuurde net veel berichten.')
  const doc = g.doc ?? (await zorgDoc(payload, sleutel))
  const soort = soortVan(sleutel)
  if (PERSOONLIJK.has(soort)) {
    const rijen = await rijenVan(payload, { and: [{ chat: { equals: doc.id } }, { lid: { equals: true } }] })
    if (rijen.some((r) => r.blok)) return fout(403, 'In dit gesprek kan je niet meer schrijven.')
    // Bij elk bericht opnieuw: een ouder die intussen een account kreeg, hoort er ook bij.
    const ouders = await metOuders(payload, await mensen(payload, { id: { in: rijen.map((r) => relId(r.user)!) } }))
    if (!ouders.ok) return ouders
    for (const o of ouders.erbij) await zetRij(payload, doc.id, o, { lid: true })
  }
  const foto = extra.foto ? await fotoBewaren(extra.foto) : null
  if (extra.foto && !foto) return fout(400, 'Die foto kunnen we niet openen.')
  const id = await withLock(`chat:${doc.id}`, () =>
    withDbLock(payload, 'chat', doc.id, async () => {
      const b = await payload.create({ collection: 'chat-berichten', data: { chat: doc.id, user: mij, tekst, belangrijk: extra.belangrijk === true, poll: opties.length ? opties : null, foto }, depth: 0, overrideAccess: true })
      await payload.update({ collection: 'chats', id: doc.id, data: { laatste: Number(b.id) }, depth: 0, overrideAccess: true })
      return Number(b.id)
    }),
  )
  await zetRij(payload, doc.id, mij, { gelezen: id })
  void verwittig(payload, mij, sleutel, doc, g.kanaal.titel, tekst || '📷 Foto', extra.belangrijk === true).catch(() => null)
  return { ok: true, id }
}

/** Een push naar wie erbij hoort, niet dempte en niet enkel meekijkt. */
async function verwittig(payload: Payload, van: number, sleutel: string, doc: Doc, titel: string, tekst: string, belangrijk: boolean) {
  const [wie, rijen] = await Promise.all([leden(payload, sleutel, doc), rijenVan(payload, { chat: { equals: doc.id } })])
  const stil = new Set(rijen.filter((r) => r.gedempt || r.blok).map((r) => relId(r.user)))
  const naar = wie.mensen.map((u) => u.id).filter((u) => u !== van && !stil.has(u) && !wie.mee.has(u))
  const naam = naamVan(wie.mensen.find((u) => u.id === van))
  if (belangrijk) {
    // Ook in de bel, en ook bij wie het gesprek dempte.
    await meld(payload, wie.mensen.map((u) => u.id).filter((u) => u !== van && !wie.mee.has(u)), { titel: `❗ ${titel || naam}`, tekst: tekst.slice(0, 300), url: `/berichten?g=${encodeURIComponent(sleutel)}` })
    return
  }
  await sendPushToUsers(payload, naar, { title: soortVan(sleutel) === 'direct' || !titel ? naam : `${naam} · ${titel}`, body: tekst.slice(0, 160), url: `/berichten?g=${encodeURIComponent(sleutel)}`, tag: `chat-${doc.id}` })
}

export async function gelezen(payload: Payload, ik: Ik, sleutel: string, tot: number): Promise<{ ok: true } | Fout> {
  const g = await mijnGesprek(payload, ik, sleutel)
  if (!g) return fout(404, 'Dit gesprek bestaat niet meer.')
  const stand = Math.min(tot, g.doc?.laatste ?? 0)
  if (g.doc && stand > (g.rij?.gelezen ?? 0)) await zetRij(payload, g.doc.id, relId(ik.id)!, { gelezen: stand })
  return { ok: true }
}

export async function instellen(payload: Payload, ik: Ik, sleutel: string, wat: 'gedempt' | 'blok', aan: boolean): Promise<{ ok: true } | Fout> {
  const g = await mijnGesprek(payload, ik, sleutel)
  if (!g) return fout(404, 'Dit gesprek bestaat niet meer.')
  if (wat === 'blok' && soortVan(sleutel) !== 'direct') return fout(400, 'Blokkeren kan enkel in een persoonlijk gesprek.')
  const doc = g.doc ?? (await zorgDoc(payload, sleutel))
  await zetRij(payload, doc.id, relId(ik.id)!, { [wat]: aan })
  return { ok: true }
}

export async function verlaat(payload: Payload, ik: Ik, sleutel: string): Promise<{ ok: true } | Fout> {
  const g = await mijnGesprek(payload, ik, sleutel)
  if (!g?.doc || soortVan(sleutel) !== 'groep') return fout(400, 'Enkel een eigen groep kan je verlaten.')
  const groep = await leden(payload, sleutel, g.doc)
  const mij = relId(ik.id)!
  // Een ouder blijft zolang zijn kind erin zit.
  const kinderen = kinderIds(ik)
  if (groep.mensen.some((u) => u.kind && kinderen.includes(relId(u.player) ?? -1))) return fout(409, 'Je kind zit in deze groep. Demp ze als je geen meldingen wil.')
  await zetRij(payload, g.doc.id, mij, { lid: false })
  return { ok: true }
}

async function bericht(payload: Payload, ik: Ik, sleutel: string, id: number) {
  const g = await mijnGesprek(payload, ik, sleutel)
  const b = g?.doc ? await payload.findByID({ collection: 'chat-berichten', id, depth: 0, disableErrors: true, overrideAccess: true }) : null
  return g?.doc && b && relId(b.chat) === g.doc.id ? { g, b, doc: g.doc } : null
}

/** Je eigen bericht weghalen, of als verantwoordelijke dat van een ander. */
export async function wis(payload: Payload, ik: Ik, sleutel: string, id: number): Promise<{ ok: true } | Fout> {
  const x = await bericht(payload, ik, sleutel, id)
  if (!x) return fout(404, 'Dit bericht is er niet meer.')
  if (relId(x.b.user) !== relId(ik.id) && !x.g.kanaal.baas) return fout(403, 'Je kan enkel je eigen bericht weghalen.')
  await fotoWissen(x.b.foto)
  await payload.update({ collection: 'chat-berichten', id, data: { tekst: '', weg: true, foto: null, poll: null }, depth: 0, overrideAccess: true })
  // Raakt updatedAt van het gesprek: zo ziet iedereen die het open heeft het meteen.
  await payload.update({ collection: 'chats', id: x.doc.id, data: { sleutel }, depth: 0, overrideAccess: true })
  return { ok: true }
}

/** Een emoji, een stem of "gelezen". Dezelfde emoji of stem nog eens = weg. */
export async function reageer(payload: Payload, ik: Ik, sleutel: string, id: number, soort: 'emoji' | 'stem' | 'gelezen', waarde: unknown): Promise<{ ok: true } | Fout> {
  const x = await bericht(payload, ik, sleutel, id)
  const mij = relId(ik.id)
  if (!x || x.b.weg || mij == null) return fout(404, 'Dit bericht is er niet meer.')
  if (soort === 'emoji' && !(EMOJI as readonly unknown[]).includes(waarde)) return fout(400, 'Kies een andere emoji.')
  if (soort === 'stem' && !(Number.isInteger(waarde) && (waarde as number) >= 0 && (waarde as number) < leesOpties(x.b.poll).length)) return fout(400, 'Die keuze bestaat niet.')
  if (soort === 'gelezen' && !x.b.belangrijk) return fout(400, 'Dit bericht vraagt geen bevestiging.')
  if (!rateLimit(`chat-reactie:${mij}`, 60, 60_000)) return fout(429, 'Even rustig.')
  const nieuw = soort === 'gelezen' ? 'ja' : String(waarde)
  const uniek = `${id}|${mij}|${soort}`
  const where: Where = { sleutel: { equals: uniek } }
  const zet = async () => (await payload.update({ collection: 'chat-reacties', where, data: { waarde: nieuw }, depth: 0, overrideAccess: true })).docs.length > 0
  const al = (await payload.find({ collection: 'chat-reacties', where, depth: 0, limit: 1, overrideAccess: true })).docs[0]
  if (al?.waarde === nieuw) {
    if (soort === 'gelezen') return { ok: true }
    await payload.delete({ collection: 'chat-reacties', where, overrideAccess: true })
  } else if (al) await zet()
  else {
    try {
      await payload.create({ collection: 'chat-reacties', data: { bericht: id, user: mij, soort, waarde: nieuw, sleutel: uniek }, depth: 0, overrideAccess: true })
    } catch (err) {
      if (!(await zet())) throw err
    }
  }
  await payload.update({ collection: 'chats', id: x.doc.id, data: { sleutel }, depth: 0, overrideAccess: true })
  return { ok: true }
}

/** Enkel wie het gesprek leidt schrijft nog, of weer iedereen. */
export async function enkelLezen(payload: Payload, ik: Ik, sleutel: string, aan: boolean): Promise<{ ok: true } | Fout> {
  const g = await mijnGesprek(payload, ik, sleutel)
  if (!g) return fout(404, 'Dit gesprek bestaat niet meer.')
  if (!g.kanaal.baas) return fout(403, 'Enkel wie het gesprek leidt, kan dit.')
  const doc = g.doc ?? (await zorgDoc(payload, sleutel))
  await payload.update({ collection: 'chats', id: doc.id, data: { enkelLezen: aan }, depth: 0, overrideAccess: true })
  return { ok: true }
}

/** Een bericht melden bij de federatie, met de tekst erbij: zij kan zelf niet meelezen. */
export async function meldBericht(payload: Payload, ik: Ik, sleutel: string, id: number): Promise<{ ok: true } | Fout> {
  const x = await bericht(payload, ik, sleutel, id)
  if (!x || x.b.weg) return fout(404, 'Dit bericht is er niet meer.')
  if (!rateLimit(`chat-meld:${relId(ik.id)}`, 10, 3_600_000)) return fout(429, 'Je meldde net al veel berichten.')
  const [van, melder] = await Promise.all([relId(x.b.user), relId(ik.id)].map((u) => (u == null ? null : payload.findByID({ collection: 'users', id: u, depth: 0, disableErrors: true, overrideAccess: true }))))
  await meld(payload, await federatieAccounts(payload), { titel: `🚩 Gemeld bericht van ${naamVan(van)}`, tekst: `"${String(x.b.tekst).slice(0, 600)}"\nGemeld door ${naamVan(melder)}.` })
  return { ok: true }
}
