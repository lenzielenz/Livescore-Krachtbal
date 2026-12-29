import type { Payload } from 'payload'

import { mayScoreMatch, type AuthedUser } from './api-auth'
import { clubFunctiesVan, functieTeamIds } from './club-functies'
import { dateStrBE, formatDateBE, formatTimeBE } from './datetime'
import { getMatchReadiness } from './matchsheet-data'
import { accountsVanSpeler, meld, meldEenmalig, relId } from './meldingen'
import { isSupportersMode } from './score-mode'
import type { Kant } from './wedstrijd-selectie'

// Rond de opstelling van de coach: hoever de wedstrijd staat (kan ze starten?), en wie bericht krijgt. De opstelling
// zelf bewaart api/matchsheet/[matchId]/lineup.

const DAG = 86_400_000
const naam = (t: unknown) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? '') : '')

/** Wat er nog ontbreekt voor de start, en of deze gebruiker mag starten. */
export type Stand = { home: boolean; away: boolean; scheidsrechter: boolean; supporters: boolean; klaar: boolean; magStarten: boolean; status: string }
export async function wedstrijdStand(payload: Payload, user: AuthedUser | null, matchId: number): Promise<Stand> {
  const [r, m, mag] = await Promise.all([getMatchReadiness(payload, matchId), payload.findByID({ collection: 'matches', id: matchId, depth: 0, disableErrors: true, overrideAccess: true }), mayScoreMatch(payload, user, matchId)])
  return { home: r.homeOk, away: r.awayOk, scheidsrechter: r.refereeOk, supporters: r.supportersMode, klaar: r.ready, magStarten: mag, status: String(m?.status ?? '') }
}

/** Wie komt, volgens het antwoord van de speler of zijn ouder. */
export async function komtVoor(payload: Payload, matchId: number): Promise<Map<number, 'ja' | 'nee'>> {
  const res = await payload.find({ collection: 'match-komt', where: { match: { equals: matchId } }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
  return new Map(res.docs.map((d) => [relId(d.player)!, d.antwoord as 'ja' | 'nee']))
}

/**
 * De coach zette zijn opstelling klaar: wie erin staat krijgt één bericht (het lid, of zijn ouders). Past de coach ze
 * daarna nog aan, dan hoort enkel wie erbij komt of eruit gaat het.
 */
export async function meldSelectie(payload: Payload, matchId: number, kant: Kant, spelers: number[], nu = Date.now()): Promise<number> {
  const m = await payload.findByID({ collection: 'matches', id: matchId, depth: 2, disableErrors: true, overrideAccess: true })
  if (!m || m.status !== 'scheduled' || new Date(m.date).getTime() < nu) return 0
  const voor = `opst|${matchId}|${kant}|`
  const al = await payload.find({ collection: 'meldingen', where: { sleutel: { like: voor } }, select: { sleutel: true }, sort: 'id', depth: 0, limit: 0, pagination: false, overrideAccess: true })
  // Het laatste bericht per speler telt: "ja" (je speelt) of "nee" (toch niet).
  const laatst = new Map<number, string>()
  for (const d of al.docs) {
    const [speler, wat] = String(d.sleutel ?? '').startsWith(voor) ? String(d.sleutel).slice(voor.length).split('|') : []
    if (speler && wat) laatst.set(Number(speler), wat)
  }
  const wanneer = `${formatDateBE(m.date, { weekday: 'long', day: 'numeric', month: 'long' })} om ${formatTimeBE(m.date)}`
  const club = m.homeTeam && typeof m.homeTeam === 'object' && m.homeTeam.club && typeof m.homeTeam.club === 'object' ? m.homeTeam.club : null
  const waar = club?.accommodatie?.trim() || club?.plaats?.trim() || ''
  let n = 0
  for (const id of new Set([...spelers, ...laatst.keys()])) {
    const wat = spelers.includes(id) ? 'ja' : 'nee'
    if (laatst.get(id) === wat || (wat === 'nee' && laatst.get(id) !== 'ja')) continue
    const p = await payload.findByID({ collection: 'players', id, depth: 0, disableErrors: true, overrideAccess: true })
    const wie = await accountsVanSpeler(payload, id)
    if (!p || !wie.length) continue
    n += await meld(payload, wie, { sleutel: `${voor}${id}|${wat}`, titel: wat === 'ja' ? `👕 ${p.name} speelt mee` : `${p.name} staat niet meer in de opstelling`, tekst: [`${naam(m.homeTeam)} – ${naam(m.awayTeam)}`, wanneer, wat === 'ja' && waar].filter(Boolean).join(' · '), url: `/match/${matchId}` })
  }
  return n
}

/** Dagelijks: speelt een ploeg vandaag of morgen en staat haar opstelling nog niet klaar, dan krijgt haar coach één bericht. */
export async function opstellingHerinneringen(payload: Payload, nu = Date.now()): Promise<number> {
  // In de supportersmodus is de opstelling een extra: geen herinnering.
  if (await isSupportersMode(payload)) return 0
  const res = await payload.find({
    collection: 'matches',
    where: { and: [{ status: { equals: 'scheduled' } }, { analyseOnly: { not_equals: true } }, { isDemo: { not_equals: true } }, { date: { greater_than: new Date(nu).toISOString() } }, { date: { less_than: new Date(nu + 2 * DAG).toISOString() } }] },
    depth: 1,
    limit: 500,
    pagination: false,
    overrideAccess: true,
  })
  if (!res.docs.length) return 0
  const bladen = await payload.find({ collection: 'matchsheets', where: { match: { in: res.docs.map((m) => m.id) } }, select: { match: true, homeLineup: true, awayLineup: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
  const blad = new Map(bladen.docs.map((b) => [relId(b.match), b]))
  const coaches = (await payload.find({ collection: 'users', where: { clubFuncties: { contains: 'coach' } }, depth: 0, limit: 0, pagination: false, overrideAccess: true })).docs.filter((u) => clubFunctiesVan(u).includes('coach'))
  let n = 0
  for (const m of res.docs)
    for (const kant of ['home', 'away'] as const) {
      const b = blad.get(Number(m.id))
      if (((kant === 'home' ? b?.homeLineup : b?.awayLineup) ?? []).length) continue
      const ploeg = relId(kant === 'home' ? m.homeTeam : m.awayTeam)
      const wie = coaches.filter((u) => functieTeamIds(u).has(String(ploeg))).map((u) => Number(u.id))
      const dag = dateStrBE(new Date(m.date)) === dateStrBE(new Date(nu)) ? 'vandaag' : formatDateBE(m.date, { weekday: 'long' })
      if (wie.length) n += await meldEenmalig(payload, wie, { sleutel: `opst-vraag|${m.id}|${kant}|${dateStrBE(new Date(m.date))}`, titel: '📋 Maak je opstelling', tekst: `${naam(m.homeTeam)} – ${naam(m.awayTeam)}, ${dag} om ${formatTimeBE(m.date)}`, url: `/opstelling/${m.id}` })
    }
  return n
}
