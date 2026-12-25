import type { Payload } from 'payload'

// Wie speelde er? De tafel noteerde het veld, elke wissel en elk doelpunt, dus het systeem weet het al: niemand moet het
// nog bevestigen. Tot het blad ingediend is, blijft het afgeleid; bij het indienen komt het vast op het blad te staan
// (deelgenomen), want dat telt voor het vastspelen en het referendum. Twee uitzonderingen:
// - de scheidsrechter verbeterde het (er werd een wissel vergeten): dan geldt zijn lijst;
// - de wedstrijd eindigde op papier: dan weet het systeem het niet en duidt hij het aan.

export type DeelnameRij = { id: number; naam: string; rugnummer: number | null; deelgenomen: boolean }
export type Speelde = { home: number[]; away: number[]; /** False: het systeem kan het niet weten (papier, geen selectie). */ bekend: boolean }

const idVan = (v: unknown): number => Number(v && typeof v === 'object' ? (v as { id?: unknown }).id : (v ?? NaN))

/** Het veld op het einde, iedereen die in een wissel voorkomt en iedereen die scoorde of wierp, uit de selectie. */
export function speeldeMee(rijen: DeelnameRij[], veld: number[], wissels: string[], actief: number[] = []): number[] {
  // Een wissel staat op het blad als "#5 Noor Maes → #1 Els Dekens" (setLineup in lib/match-engine.ts).
  const genoemd = new Set(wissels.flatMap((w) => w.split(' → ')).map((x) => x.replace(/^#\S+ /, '')))
  return rijen.filter((r) => veld.includes(r.id) || actief.includes(r.id) || genoemd.has(r.naam)).map((r) => r.id)
}

/** De selectie van een kant zoals ze op het blad staat (spelers opgehaald: depth 1 of meer). */
export function deelnameRijen(rijen: unknown): DeelnameRij[] {
  return (Array.isArray(rijen) ? rijen : [])
    .map((r: { player?: { id?: number; name?: string; shirtNumber?: number } | number; rugnummer?: number | null; deelgenomen?: boolean | null }) => {
      const p = typeof r.player === 'object' ? r.player : null
      return { id: Number(p ? p.id : r.player), naam: p?.name ?? `#${r.player}`, rugnummer: r.rugnummer ?? p?.shirtNumber ?? null, deelgenomen: Boolean(r.deelgenomen) }
    })
    .filter((s) => Number.isFinite(s.id))
}

/** Wie speelde in deze wedstrijd. `sheet` met de spelers opgehaald (depth 1 of meer). */
export async function wieSpeelde(payload: Payload, matchId: number | string, sheet: { homeLineup?: unknown; awayLineup?: unknown } | null | undefined): Promise<Speelde> {
  const id = Number(matchId)
  const rijen = { home: deelnameRijen(sheet?.homeLineup), away: deelnameRijen(sheet?.awayLineup) }
  const verbeterd = { home: rijen.home.filter((r) => r.deelgenomen).map((r) => r.id), away: rijen.away.filter((r) => r.deelgenomen).map((r) => r.id) }
  const klaar = (s: { home: number[]; away: number[] }): Speelde => ({ ...s, bekend: s.home.length > 0 && s.away.length > 0 })
  if (verbeterd.home.length && verbeterd.away.length) return klaar(verbeterd)

  const match = await payload.findByID({ collection: 'matches', id, depth: 0, overrideAccess: true }).catch(() => null)
  if (!match) return klaar(verbeterd)
  const events = (await payload.find({ collection: 'match-events', where: { and: [{ match: { equals: id } }, { type: { in: ['half_end', 'substitution'] } }] }, depth: 0, limit: 400, overrideAccess: true })).docs
  // Het eindsignaal komt van de tafel. Ging het op papier verder, dan ontbreekt het, en misschien ook een wissel.
  const gevolgd = match.status === 'finished' && events.some((e) => e.type === 'half_end' && Number(e.half) === Number(match.currentHalf ?? 1))
  if (!gevolgd) return klaar(verbeterd)
  const worpen = (await payload.find({ collection: 'throws', where: { match: { equals: id } }, depth: 0, limit: 5000, pagination: false, overrideAccess: true, select: { player: true } })).docs
  const doelen = (match.simpleScore as { goals?: { scorerId?: unknown }[] } | null)?.goals ?? []
  const actief = [...worpen.map((w) => idVan(w.player)), ...doelen.map((g) => idVan(g.scorerId))]
  const kant = (side: 'home' | 'away') => {
    if (verbeterd[side].length) return verbeterd[side]
    const team = idVan(side === 'home' ? match.homeTeam : match.awayTeam)
    const bewaard = ((side === 'home' ? match.homeLineup : match.awayLineup) ?? []).map(idVan)
    // Nooit gewisseld: de eerste vier van de selectie stonden op het veld (resolveLineup in lib/match-engine.ts).
    const veld = bewaard.length ? bewaard : rijen[side].slice(0, 4).map((r) => r.id)
    return speeldeMee(rijen[side], veld, events.filter((e) => e.type === 'substitution' && idVan(e.team) === team).map((e) => String(e.note ?? '')), actief)
  }
  return klaar({ home: kant('home'), away: kant('away') })
}

/** Wat er aangevinkt staat als de scheidsrechter het opent: wat we weten, en anders de hele selectie. */
export const deelnameVoorstel = (speelde: number[], rijen: { id: number }[]): number[] => (speelde.length ? speelde : rijen.map((r) => r.id))

/** De rijen van het blad met `deelgenomen` ingevuld. */
export const metDeelname = <T extends { player?: unknown; deelgenomen?: boolean | null }>(rijen: T[] | null | undefined, speelde: number[]): T[] => (rijen ?? []).map((r) => ({ ...r, deelgenomen: speelde.includes(idVan(r.player)) }))

/** Zelfde rijen om te bewaren: een opgehaalde speler wordt weer zijn id. */
export const deelnameOmTeBewaren = <T extends { player?: unknown; deelgenomen?: boolean | null }>(rijen: T[] | null | undefined, speelde: number[]) => metDeelname(rijen, speelde).map((r) => ({ ...r, player: idVan(r.player) }))
