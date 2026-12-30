import type { Payload } from 'payload'

import { competitionWhere } from './analyse-access'
import { dedupeKey } from './dedupe'

export type ClubKeuze = { id: number; name: string }

/** De clubs om uit te kiezen, op naam. Een dubbel aangemaakte club staat er één keer in, in de meest leesbare
 *  schrijfwijze (meeste woorden, dan de langste). */
export async function clubKeuzes(payload: Payload): Promise<ClubKeuze[]> {
  const res = await payload
    .find({ collection: 'clubs', where: competitionWhere(), sort: 'name', depth: 0, limit: 500 })
    .catch(() => ({ docs: [] as ClubKeuze[] }))
  const woorden = (s: string) => s.split(' ').length
  const uit = new Map<string, ClubKeuze>()
  for (const c of res.docs) {
    const name = String(c.name ?? '')
    if (!name) continue
    const al = uit.get(dedupeKey(name))
    if (!al || woorden(name) > woorden(al.name) || (woorden(name) === woorden(al.name) && name.length > al.name.length)) uit.set(dedupeKey(name), { id: Number(c.id), name })
  }
  return [...uit.values()].sort((a, b) => a.name.localeCompare(b.name))
}
