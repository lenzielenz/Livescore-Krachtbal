import type { Payload, Where } from 'payload'

import { userClubId, userPlayerId } from './access'
import { clubFunctiesVan, functieTeamIds, magTrainingVoor } from './club-functies'
import { formatDateTimeBE } from './datetime'
import { IN_PLOEG } from './indeling'
import { accountsVanSpeler, clubStaf, meld, meldEenmalig, relId } from './meldingen'
import { kinderIds } from './ouders'
import { reeksNaam } from './reeksen'
import { plaatsVrij } from './samen'

// "Kom je?": spelers en ouders tikken per wedstrijd aan of ze komen, de coach ziet wie hij heeft.
//   · antwoorden   de speler, zijn ouder(s), of wie de ploeg leidt
//   · lezen        enkel wie de ploeg leidt; een speler ziet zijn eigen antwoord
//   · afzeggen     binnen 48 uur vóór de aftrap: de coach krijgt een melding
//   · herinneren   de coach met één knop, of vanzelf twee dagen vooraf — maar enkel bij ploegen die het
//                  gebruiken (minstens één antwoord voor die wedstrijd), zodat niemand ongevraagd post krijgt

export type Komt = 'ja' | 'nee'
export type SpelerKomt = { id: number; naam: string; antwoord: Komt | null }
export type WedstrijdKomt = { matchId: number; teamId: number; ploeg: string; aftrap: string; thuis: string; uit: string; spelers: SpelerKomt[] }
export type MijnKomt = { matchId: number; playerId: number; speler: string; aftrap: string; thuis: string; uit: string; antwoord: Komt | null }

const DAG = 86_400_000
/** Zoveel dagen vooruit wordt er gevraagd. */
export const KOMT_DAGEN = 21
const LAAT_MS = 2 * DAG

export const komtSleutel = (matchId: number, playerId: number) => `${matchId}|${playerId}`

const naam = (t: unknown) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? '?') : '?')

export async function komende(payload: Payload, teamIds: number[], nu: number, totMs = KOMT_DAGEN * DAG) {
  if (!teamIds.length) return []
  const res = await payload.find({
    collection: 'matches',
    where: {
      and: [
        { or: [{ homeTeam: { in: teamIds } }, { awayTeam: { in: teamIds } }] },
        { status: { equals: 'scheduled' } },
        { analyseOnly: { not_equals: true } },
        { isDemo: { not_equals: true } },
        { date: { greater_than: new Date(nu).toISOString() } },
        { date: { less_than: new Date(nu + totMs).toISOString() } },
      ],
    },
    select: { homeTeam: true, awayTeam: true, date: true },
    sort: 'date',
    depth: 1,
    limit: 500,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs
}

async function antwoorden(payload: Payload, where: Where): Promise<Map<string, Komt>> {
  const res = await payload.find({ collection: 'match-komt', where, depth: 0, limit: 10000, pagination: false, overrideAccess: true })
  return new Map(res.docs.map((d) => [d.sleutel, d.antwoord]))
}

/** De actieve spelers van deze ploegen. */
export async function spelersVan(payload: Payload, teamIds: number[]) {
  const res = await payload.find({
    collection: 'players',
    where: { and: [{ team: { in: teamIds } }, ...IN_PLOEG, { analyseOnly: { not_equals: true } }, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }] },
    select: { name: true, team: true },
    sort: 'name',
    depth: 0,
    limit: 5000,
    pagination: false,
    overrideAccess: true,
  })
  return res.docs.map((p) => ({ id: Number(p.id), naam: String(p.name ?? ''), team: relId(p.team) }))
}

/** De spelers voor wie deze gebruiker antwoordt: zichzelf en zijn kinderen. */
export function eigenSpelers(user: unknown): number[] {
  const zelf = relId(userPlayerId(user))
  return [...new Set([...(zelf != null ? [zelf] : []), ...kinderIds(user)])]
}

/** De vragen voor op de startpagina: de komende wedstrijden van mezelf en mijn kinderen. */
export async function mijnVragen(payload: Payload, user: unknown, nu = Date.now(), max = 6): Promise<MijnKomt[]> {
  const ids = eigenSpelers(user)
  if (!ids.length) return []
  const spelers = await payload.find({ collection: 'players', where: { and: [{ id: { in: ids } }, ...IN_PLOEG, { actief: { not_equals: false } }, { soortLid: { not_equals: 'lid' } }] }, select: { name: true, voornaam: true, team: true }, depth: 0, limit: 20, overrideAccess: true })
  const teams = [...new Set(spelers.docs.map((p) => relId(p.team)).filter((x): x is number => x != null))]
  const [wedstrijden, al] = await Promise.all([komende(payload, teams, nu), antwoorden(payload, { player: { in: ids } })])
  const uit: MijnKomt[] = []
  for (const m of wedstrijden) {
    for (const p of spelers.docs) {
      const t = relId(p.team)
      if (t == null || (t !== relId(m.homeTeam) && t !== relId(m.awayTeam))) continue
      uit.push({
        matchId: Number(m.id),
        playerId: Number(p.id),
        speler: String(p.voornaam || p.name || ''),
        aftrap: String(m.date),
        thuis: naam(m.homeTeam),
        uit: naam(m.awayTeam),
        antwoord: al.get(komtSleutel(Number(m.id), Number(p.id))) ?? null,
      })
    }
  }
  return uit.slice(0, max)
}

type Ploeg = { id: number; name?: unknown; club?: unknown; category?: string | null; reeks?: string | null }
// Bewust niet magOpstellingVoor: dat laat elke scheidsrechter toe, en die heeft hier niets te zoeken.
const leidt = (user: unknown, t: Ploeg) => magTrainingVoor(user, t)

/** De ploegen die deze gebruiker leidt, in zijn eigen club. */
export async function ploegenVan(payload: Payload, user: unknown): Promise<Ploeg[]> {
  const club = userClubId(user)
  if (club == null) return []
  const res = await payload.find({ collection: 'teams', where: { and: [{ club: { equals: club } }, { analyseOnly: { not_equals: true } }] }, sort: 'name', depth: 0, limit: 200, overrideAccess: true })
  return (res.docs as unknown as Ploeg[]).filter((t) => leidt(user, t))
}

/** Per komende wedstrijd van die ploegen: wie komt, wie niet, wie antwoordde nog niet. */
export async function wieKomt(payload: Payload, ploegen: Ploeg[], nu = Date.now()): Promise<WedstrijdKomt[]> {
  const ids = ploegen.map((p) => p.id)
  if (!ids.length) return []
  const [wedstrijden, spelers] = await Promise.all([komende(payload, ids, nu), spelersVan(payload, ids)])
  const al = wedstrijden.length ? await antwoorden(payload, { match: { in: wedstrijden.map((m) => m.id) } }) : new Map<string, Komt>()
  const uit: WedstrijdKomt[] = []
  for (const m of wedstrijden) {
    for (const t of ploegen) {
      if (t.id !== relId(m.homeTeam) && t.id !== relId(m.awayTeam)) continue
      const lijst = spelers.filter((p) => p.team === t.id)
      if (!lijst.length) continue
      uit.push({
        matchId: Number(m.id),
        teamId: t.id,
        // Ploegen van één club heten vaak hetzelfde: de reeks maakt het verschil.
        ploeg: t.reeks ? reeksNaam(t.reeks) : String(t.name ?? ''),
        aftrap: String(m.date),
        thuis: naam(m.homeTeam),
        uit: naam(m.awayTeam),
        spelers: lijst.map((p) => ({ id: p.id, naam: p.naam, antwoord: al.get(komtSleutel(Number(m.id), p.id)) ?? null })),
      })
    }
  }
  return uit
}

export type Uitkomst = { ok: true } | { ok: false; status: number; error: string }
const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })

/** Eén antwoord bewaren (null = wissen). Controleert de rechten, de ploeg en dat de wedstrijd nog komt. */
export async function antwoord(payload: Payload, user: unknown, matchId: number, playerId: number, a: Komt | null, nu = Date.now()): Promise<Uitkomst> {
  const speler = await payload.findByID({ collection: 'players', id: playerId, depth: 1, disableErrors: true, overrideAccess: true })
  const ploeg = speler?.team && typeof speler.team === 'object' ? (speler.team as unknown as Ploeg) : null
  const zelf = eigenSpelers(user).includes(playerId)
  // Eén antwoord voor "bestaat niet" en "mag niet": zo verraadt de route niet welke spelers er zijn.
  if (!speler || !ploeg || (!zelf && !leidt(user, ploeg))) return fout(403, 'Je kan enkel voor jezelf, je kind of je ploeg antwoorden.')
  const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 1, disableErrors: true, overrideAccess: true })
  if (!m || m.analyseOnly || (relId(m.homeTeam) !== ploeg.id && relId(m.awayTeam) !== ploeg.id)) return fout(404, 'Deze ploeg speelt die wedstrijd niet.')
  const aftrap = new Date(String(m.date)).getTime()
  if (m.status !== 'scheduled' || !(aftrap > nu)) return fout(409, 'Deze wedstrijd is al begonnen.')

  const sleutel = komtSleutel(matchId, playerId)
  const where: Where = { sleutel: { equals: sleutel } }
  if (a == null) {
    await payload.delete({ collection: 'match-komt', where, overrideAccess: true })
    return { ok: true }
  }
  const werkBij = async () => (await payload.update({ collection: 'match-komt', where, data: { antwoord: a }, depth: 0, overrideAccess: true })).docs.length > 0
  if (!(await werkBij())) {
    try {
      await payload.create({ collection: 'match-komt', data: { match: matchId, player: playerId, sleutel, antwoord: a }, depth: 0, overrideAccess: true })
    } catch (err) {
      if (!(await werkBij())) throw err
    }
  }
  if (a === 'nee') await plaatsVrij(payload, matchId, playerId).catch(() => undefined)
  if (zelf && a === 'nee' && aftrap - nu < LAAT_MS) {
    await meldEenmalig(payload, await leidersVan(payload, ploeg), {
      sleutel: `komt-niet|${sleutel}`,
      titel: `✕ ${String(speler.name ?? 'Een speler')} komt niet`,
      tekst: `${naam(m.homeTeam)} – ${naam(m.awayTeam)}, ${formatDateTimeBE(String(m.date))}`,
      url: '/club/wie-komt',
    }).catch(() => 0)
  }
  return { ok: true }
}

/** De coach(es) van de ploeg; is er geen aangesteld, dan de clubstaf. */
async function leidersVan(payload: Payload, t: Ploeg): Promise<number[]> {
  const club = relId(t.club)
  if (club == null) return []
  const res = await payload.find({ collection: 'users', where: { and: [{ club: { equals: club } }, { clubFuncties: { contains: 'coach' } }] }, depth: 0, limit: 100, overrideAccess: true })
  const coaches = res.docs.filter((u) => clubFunctiesVan(u).includes('coach') && functieTeamIds(u).has(String(t.id))).map((u) => Number(u.id))
  return coaches.length ? coaches : clubStaf(payload, club, 'wedstrijden')
}

/** De coach herinnert wie nog niet antwoordde. Geeft het aantal verwittigde spelers, of null als het niet mag. */
export async function herinner(payload: Payload, user: unknown, matchId: number, teamId: number, nu = Date.now()): Promise<number | null> {
  const t = (await payload.findByID({ collection: 'teams', id: teamId, depth: 0, disableErrors: true, overrideAccess: true })) as unknown as Ploeg | null
  if (!t || !leidt(user, t)) return null
  const w = (await wieKomt(payload, [t], nu)).find((x) => x.matchId === matchId)
  let n = 0
  for (const s of w?.spelers ?? []) if (s.antwoord == null && (await meld(payload, await accountsVanSpeler(payload, s.id), vraag(w!, s))) > 0) n += 1
  return n
}

const vraag = (w: WedstrijdKomt, s: SpelerKomt) => ({ titel: `Komt ${s.naam}?`, tekst: `${w.thuis} – ${w.uit}, ${formatDateTimeBE(w.aftrap)}`, url: '/hub' })

/** Dagelijks: twee dagen vooraf wie nog niet antwoordde, één keer, enkel bij ploegen die het gebruiken. */
export async function komtHerinneringen(payload: Payload, nu: Date = new Date()): Promise<number> {
  const recent = await payload.find({
    collection: 'match-komt',
    where: { and: [{ 'match.date': { greater_than: nu.toISOString() } }, { 'match.date': { less_than: new Date(nu.getTime() + 2.5 * DAG).toISOString() } }, { 'match.status': { equals: 'scheduled' } }] },
    depth: 0,
    limit: 5000,
    pagination: false,
    overrideAccess: true,
  })
  if (!recent.docs.length) return 0
  const gebruikt = new Set(recent.docs.map((d) => d.sleutel))
  const matches = new Set(recent.docs.map((d) => relId(d.match)))
  const spelers = await payload.find({ collection: 'players', where: { id: { in: [...new Set(recent.docs.map((d) => relId(d.player)!))] } }, select: { team: true }, depth: 0, limit: 5000, pagination: false, overrideAccess: true })
  const teamIds = [...new Set(spelers.docs.map((p) => relId(p.team)).filter((x): x is number => x != null))]
  const ploegen = teamIds.length ? ((await payload.find({ collection: 'teams', where: { id: { in: teamIds } }, depth: 0, limit: teamIds.length, overrideAccess: true })).docs as unknown as Ploeg[]) : []
  let n = 0
  for (const w of await wieKomt(payload, ploegen, nu.getTime())) {
    if (!matches.has(w.matchId) || !w.spelers.some((s) => gebruikt.has(komtSleutel(w.matchId, s.id)))) continue
    for (const s of w.spelers) {
      if (s.antwoord != null) continue
      const accounts = await accountsVanSpeler(payload, s.id)
      if (accounts.length && (await meldEenmalig(payload, accounts, { ...vraag(w, s), sleutel: `komt-vraag|${komtSleutel(w.matchId, s.id)}` }))) n += 1
    }
  }
  return n
}
