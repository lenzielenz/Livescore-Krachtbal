import type { CollectionAfterChangeHook, FieldHook, Payload } from 'payload'

// Wat de federatie bij een club uitzette, bij elk account van die club. Eén keer opgehaald voor alle clubs samen en
// kort onthouden: rechten worden bij elke klik gelezen en zelden gewijzigd.

const GELDIG_MS = 15_000
type Kast = { op: number; van: Map<number, string> }
const wereld = globalThis as { __clubUit?: Kast | null; __clubUitBezig?: Promise<Kast> | null }

async function laad(payload: Payload): Promise<Kast> {
  const res = await payload.find({ collection: 'clubs', where: { rechtenUit: { exists: true } }, select: { rechtenUit: true }, depth: 0, limit: 2000, pagination: false, overrideAccess: true })
  return { op: Date.now(), van: new Map(res.docs.filter((c) => c.rechtenUit).map((c) => [Number(c.id), String(c.rechtenUit)])) }
}

async function clubUitVan(payload: Payload, club: number): Promise<string> {
  const kast = wereld.__clubUit
  if (kast && Date.now() - kast.op < GELDIG_MS) return kast.van.get(club) ?? ''
  wereld.__clubUitBezig ??= laad(payload)
    .then((k) => (wereld.__clubUit = k))
    .finally(() => {
      wereld.__clubUitBezig = null
    })
  return (await wereld.__clubUitBezig).van.get(club) ?? ''
}

/** Het veld users.clubUit: niet bewaard, telkens gelezen bij de club. */
export const leesClubUit: FieldHook = async ({ data, originalDoc, req }) => {
  const c = data?.club ?? (originalDoc as { club?: unknown } | undefined)?.club
  const id = Number(c && typeof c === 'object' ? (c as { id?: unknown }).id : c)
  return c != null && Number.isFinite(id) ? clubUitVan(req.payload, id) : ''
}

/** De federatie wijzigde een club: vanaf nu gelden de nieuwe rechten. */
export const vergeetClubUit: CollectionAfterChangeHook = ({ doc, previousDoc }) => {
  if (doc.rechtenUit !== previousDoc?.rechtenUit) wereld.__clubUit = null
  return doc
}
export const wisClubUit = (): void => {
  wereld.__clubUit = null
}
