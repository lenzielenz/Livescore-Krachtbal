import type { Payload, Where } from 'payload'
import { magInClub } from './club-rechten'

import { accountsVanSpeler, meld, relId } from './meldingen'
import { reeksNaam } from './reeksen'
import { eigenSpelers, ploegenVan, spelersVan, type Uitkomst } from './wie-komt'

// Een woordje van de coach aan één speler. Zien: de speler, zijn ouders en wie zijn ploeg leidt.
// Andere spelers en de federatie zien het niet.

export type Feedback = { id: number; playerId: number; speler: string; soort: 'top' | 'werkpunt'; tekst: string; door: string; op: string; mijn: boolean }
export type FeedbackSpeler = { id: number; naam: string; teamId: number; ploeg: string }

const fout = (status: number, error: string): Uitkomst => ({ ok: false, status, error })

async function lees(payload: Payload, user: unknown, where: Where, limit: number): Promise<Feedback[]> {
  const mij = relId((user as { id?: unknown } | null)?.id)
  const res = await payload.find({ collection: 'speler-feedback', where, sort: '-createdAt', depth: 1, limit, overrideAccess: true })
  return res.docs.map((d) => {
    const p = d.player && typeof d.player === 'object' ? d.player : null
    return { id: Number(d.id), playerId: relId(d.player)!, speler: String(p?.voornaam || p?.name || ''), soort: d.soort, tekst: d.tekst, door: d.naam ?? '', op: d.createdAt, mijn: relId(d.door) === mij }
  })
}

/** Voor de speler of ouder: het laatste. */
export async function mijnFeedback(payload: Payload, user: unknown): Promise<Feedback[]> {
  const ids = eigenSpelers(user)
  return ids.length ? lees(payload, user, { player: { in: ids } }, 10) : []
}

/** Voor wie een ploeg leidt: zijn spelers, en wat er al gezegd is. */
export async function feedbackVoorLeider(payload: Payload, user: unknown): Promise<{ spelers: FeedbackSpeler[]; feedback: Feedback[] }> {
  const ploegen = new Map((await ploegenVan(payload, user)).map((p) => [p.id, p.reeks ? reeksNaam(p.reeks) : String(p.name ?? '')]))
  if (!ploegen.size) return { spelers: [], feedback: [] }
  const spelers = (await spelersVan(payload, [...ploegen.keys()])).map((s) => ({ id: s.id, naam: s.naam, teamId: s.team!, ploeg: ploegen.get(s.team!)! }))
  return { spelers, feedback: spelers.length ? await lees(payload, user, { player: { in: spelers.map((s) => s.id) } }, 500) : [] }
}

async function leidtSpeler(payload: Payload, user: unknown, playerId: number): Promise<boolean> {
  const p = await payload.findByID({ collection: 'players', id: playerId, depth: 0, disableErrors: true, overrideAccess: true })
  const team = relId(p?.team)
  return team != null && (await ploegenVan(payload, user)).some((x) => x.id === team)
}

export async function feedbackGeven(payload: Payload, user: { id?: unknown; name?: unknown }, v: { playerId: number; soort: unknown; tekst: unknown }): Promise<Uitkomst> {
  if (!(await leidtSpeler(payload, user, v.playerId))) return fout(403, 'Je leidt de ploeg van deze speler niet.')
  const tekst = String(v.tekst ?? '').trim().slice(0, 500)
  if (!tekst || (v.soort !== 'top' && v.soort !== 'werkpunt')) return fout(400, 'Schrijf iets.')
  const naam = String(user.name ?? '').trim() || 'Je coach'
  await payload.create({ collection: 'speler-feedback', data: { player: v.playerId, door: relId(user.id), naam, soort: v.soort, tekst }, overrideAccess: true })
  await meld(payload, await accountsVanSpeler(payload, v.playerId), { titel: v.soort === 'top' ? '👍 Goed bezig!' : '🎯 Een tip van je coach', tekst: `Van ${naam}`, url: '/hub' }).catch(() => 0)
  return { ok: true }
}

/** Wissen: wie het schreef, of de clubstaf van die ploeg. */
export async function feedbackWissen(payload: Payload, user: { id?: unknown }, id: number): Promise<Uitkomst> {
  const f = await payload.findByID({ collection: 'speler-feedback', id, depth: 0, disableErrors: true, overrideAccess: true })
  const mag = f && ((relId(f.door) != null && relId(f.door) === relId(user.id)) || (magInClub(user, 'leden') && (await leidtSpeler(payload, user, relId(f.player)!))))
  if (!mag) return fout(404, 'Niet gevonden.')
  await payload.delete({ collection: 'speler-feedback', id, overrideAccess: true })
  return { ok: true }
}
