import type { CollectionBeforeChangeHook, Payload } from 'payload'

import type { UserRole } from './access'
import { CLUB_FUNCTIES } from './club-functies'
import { type ClubRecht, leesRechten, schrijfRechten } from './club-rechten'
import { relId } from './meldingen'

// Een functie (coach, trainer, jeugdverantwoordelijke …) geeft rechten, en die hangen aan een account. Maar een club kent
// haar leden, ook wie nog geen login heeft. Dan wacht de functie op het lid zelf, en gaat ze vanzelf naar het account
// zodra dat eraan hangt.

const lijst = (v: unknown): string[] => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean)

export const wachtFuncties = (p: { wachtFuncties?: string | null; wachtTeams?: string | null }) => ({
  functies: lijst(p.wachtFuncties).filter((f) => CLUB_FUNCTIES.has(f)),
  teams: lijst(p.wachtTeams).map(Number).filter((n) => Number.isInteger(n) && n > 0),
})

export type Keuze = { functies: string[]; teams: number[] }
type Fout = { ok: false; status: number; error: string }

/** Wat de club doorstuurt: bestaande functies, en enkel ploegen van haarzelf. */
export async function leesKeuze(payload: Payload, club: number | string, body: Record<string, unknown>): Promise<({ ok: true } & Keuze) | Fout> {
  const functies = [...new Set((Array.isArray(body.clubFuncties) ? body.clubFuncties : []).map(String))]
  if (functies.some((f) => !CLUB_FUNCTIES.has(f))) return { ok: false, status: 400, error: 'Ongeldige functie.' }
  const teams = [...new Set((Array.isArray(body.functieTeams) ? body.functieTeams : []).map(Number).filter(Number.isFinite))]
  if (teams.length) {
    const eigen = await payload.find({ collection: 'teams', where: { and: [{ id: { in: teams } }, { club: { equals: club } }] }, depth: 0, limit: teams.length, overrideAccess: true })
    if (eigen.docs.length !== teams.length) return { ok: false, status: 403, error: 'Je kan enkel ploegen van je eigen club toekennen.' }
  }
  return { ok: true, functies, teams }
}

/** Een lid zonder login: de functies wachten op zijn ledenfiche. */
export const zetWachtend = (payload: Payload, speler: number, k: Keuze) =>
  payload.update({ collection: 'players', id: speler, data: { wachtFuncties: k.functies.join(','), wachtTeams: k.teams.join(',') }, depth: 0, overrideAccess: true })

/** Zo ook met wat hij in de club mag (lib/club-rechten.ts). */
export const zetWachtendeRechten = (payload: Payload, speler: number, r: ClubRecht[]) =>
  payload.update({ collection: 'players', id: speler, data: { wachtRechten: schrijfRechten(r) }, depth: 0, overrideAccess: true })

/** Eén recht of meer maakt iemand medewerker van zijn club; geen enkel maakt hem weer gewoon lid. */
export function rollenMetRechten(rollen: UserRole[], r: ClubRecht[]): UserRole[] {
  const rest = rollen.filter((x) => x !== 'club-medewerker' && x !== 'club-lid' && x !== 'viewer')
  return [...rest, r.length ? 'club-medewerker' : 'club-lid']
}

/** Hangt er een account aan een lid (nieuw, of net gekoppeld), dan krijgt het de functies en rechten die klaarstonden. */
export const neemWachtendeFuncties: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const speler = relId(data.player)
  if (speler == null || speler === relId(originalDoc?.player)) return data
  const p = await req.payload.findByID({ collection: 'players', id: speler, depth: 1, disableErrors: true, overrideAccess: true, req })
  if (!p) return data
  const w = wachtFuncties(p)
  const rechten = leesRechten(p.wachtRechten)
  if (!w.functies.length && !rechten.length) return data
  // Enkel als het account bij de club van dat lid hoort: een functie geldt nergens anders.
  const club = relId(data.club ?? originalDoc?.club)
  const clubVanLid = relId(p.club) ?? (p.team && typeof p.team === 'object' ? relId(p.team.club) : null)
  if (club == null || club !== clubVanLid) return data
  const al = <T>(k: string) => ((data[k] ?? originalDoc?.[k] ?? []) as T[])
  data.clubFuncties = [...new Set([...al<string>('clubFuncties'), ...w.functies])]
  data.functieTeams = [...new Set([...al<unknown>('functieTeams').map((t) => relId(t)!), ...w.teams])]
  const rollen = al<UserRole>('roles')
  if (rechten.length && !rollen.some((r) => r === 'admin' || r === 'federatie' || r === 'club-beheerder')) {
    data.roles = rollenMetRechten(rollen, rechten)
    data.clubRechten = schrijfRechten(rechten)
  }
  await req.payload.update({ collection: 'players', id: speler, data: { wachtFuncties: '', wachtTeams: '', wachtRechten: '' }, depth: 0, overrideAccess: true, req })
  return data
}
