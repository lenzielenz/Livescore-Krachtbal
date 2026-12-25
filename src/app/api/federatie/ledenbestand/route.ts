import { authUser, isFederationLevel } from '@/lib/api-auth'
import { competitionWhere } from '@/lib/analyse-access'
import { herkenKolommen, LB_VELDEN, type LbKolommen } from '@/lib/ledenbestand'
import { bestandLezen, type ClubKeuzes, LB_MAX_BYTES, LB_MAX_RIJEN, ledenbestandInlezen, ledenbestandPlan, ledenbestandTerug, type LbInvoer } from '@/lib/ledenbestand-server'
import { getPayloadClient } from '@/lib/payload-client'

const klaar = (v: unknown, status = 200) => Response.json(v, { status })

/** Alles wat van het scherm komt opnieuw ontleden: het zijn persoonsgegevens, geen vertrouwde vorm. */
function invoer(b: Record<string, unknown>): LbInvoer | null {
  if (!Array.isArray(b.rijen) || b.rijen.length > LB_MAX_RIJEN) return null
  const kolommen: LbKolommen = {}
  const k = (b.kolommen ?? {}) as Record<string, unknown>
  for (const v of LB_VELDEN) if (Number.isInteger(k[v]) && Number(k[v]) >= 0 && Number(k[v]) < 200) kolommen[v] = Number(k[v])
  const clubs: ClubKeuzes = {}
  for (const [n, w] of Object.entries((b.clubs ?? {}) as Record<string, unknown>)) if (w === 'nieuw' || w === 'overslaan' || (Number.isInteger(w) && Number(w) > 0)) clubs[n] = w as ClubKeuzes[string]
  return {
    rijen: (b.rijen as unknown[]).map((r) => (Array.isArray(r) ? r.slice(0, 200).map((c) => String(c ?? '').slice(0, 200)) : [])),
    titelrij: Number.isInteger(b.titelrij) ? Number(b.titelrij) : -1,
    kolommen,
    clubs,
    vasteClub: typeof b.vasteClub === 'string' ? b.vasteClub.slice(0, 120) : '',
  }
}

/**
 * Het ledenbestand van de federatie (lib/ledenbestand-server.ts). Enkel de federatie.
 *   multipart { file }                                → de rijen, met de herkende kolommen
 *   { actie: 'plan', rijen, titelrij, kolommen, … }   → wat er zou gebeuren (verandert niets)
 *   { actie: 'inlezen', …, ref, inOrde }              → een stuk inlezen
 *   { actie: 'terug', ref }                           → die invoer terugdraaien
 */
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return klaar({ error: 'Niet ingelogd.' }, 401)
  if (!isFederationLevel(user)) return klaar({ error: 'Enkel de federatie.' }, 403)
  try {
    if ((req.headers.get('content-type') ?? '').includes('multipart/form-data')) {
      const file = (await req.formData()).get('file')
      if (!file || typeof file !== 'object') return klaar({ error: 'Kies een bestand.' }, 400)
      if (file.size > LB_MAX_BYTES) return klaar({ error: 'Het bestand is te groot (hoogstens 8 MB).' }, 400)
      const r = bestandLezen(Buffer.from(await file.arrayBuffer()), file.name)
      if (!r.ok) return klaar({ error: r.error }, r.status)
      const clubs = await payload.find({ collection: 'clubs', where: competitionWhere(), select: { name: true }, depth: 0, limit: 0, pagination: false, overrideAccess: true })
      return klaar({ rijen: r.rijen, ...herkenKolommen(r.rijen, clubs.docs.map((c) => String(c.name))) })
    }
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
    if (b.actie === 'terug') {
      const r = await ledenbestandTerug(payload, String(b.ref ?? ''))
      return r.ok ? klaar(r) : klaar({ error: r.error }, r.status)
    }
    const inv = invoer(b)
    if (!inv) return klaar({ error: 'Geen rijen meegestuurd.' }, 400)
    if (b.actie === 'plan') return klaar(await ledenbestandPlan(payload, inv))
    if (b.actie === 'inlezen') {
      const r = await ledenbestandInlezen(payload, { ...inv, ref: String(b.ref ?? ''), inOrde: b.inOrde === true })
      return r.ok ? klaar(r) : klaar({ error: r.error }, r.status)
    }
    return klaar({ error: 'Onbekende actie.' }, 400)
  } catch (err) {
    return klaar({ error: (err as Error).message }, 400)
  }
}
