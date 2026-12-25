import type { Payload } from 'payload'

// Wie speelde er? De tafel noteerde het veld en elke wissel, dus het systeem weet het al: de scheidsrechter moet het na de
// wedstrijd enkel nog bevestigen (aftekenen, scheidsrechterspagina).

export type DeelnameRij = { id: number; naam: string; rugnummer: number | null; deelgenomen: boolean }

/** Bevestigde deelname; anders het veld en iedereen die in een wissel voorkomt; zonder wissels de hele selectie. */
export function speeldeMee(rijen: DeelnameRij[], veld: number[], wissels: string[]): number[] {
  const bevestigd = rijen.filter((r) => r.deelgenomen)
  if (bevestigd.length) return bevestigd.map((r) => r.id)
  if (!wissels.length) return rijen.map((r) => r.id)
  // Een wissel staat op het blad als "#5 Noor Maes → #1 Els Dekens" (setLineup in lib/match-engine.ts).
  const genoemd = new Set(wissels.flatMap((w) => w.split(' → ')).map((x) => x.replace(/^#\S+ /, '')))
  return rijen.filter((r) => veld.includes(r.id) || genoemd.has(r.naam)).map((r) => r.id)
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

/** De wissels van een wedstrijd, per ploeg. */
export async function wisselNotas(payload: Payload, matchId: number, teamId: number): Promise<string[]> {
  const r = await payload.find({ collection: 'match-events', where: { and: [{ match: { equals: matchId } }, { type: { equals: 'substitution' } }, { team: { equals: teamId } }] }, depth: 0, limit: 200, overrideAccess: true })
  return r.docs.map((e) => String(e.note ?? ''))
}
