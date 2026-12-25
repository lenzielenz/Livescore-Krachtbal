import { authUser } from '@/lib/api-auth'
import { leesJson } from '@/lib/federatie-api'
import { kijkerVan } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { vergaderingDoen, vergaderingMaken } from '@/lib/vergaderingen-server'

// Vergaderingen (rechten en regels: lib/vergaderingen-server.ts).
//   POST { actie: 'maak', van: 'club' | code van het comité, dag, uur, plaats }
//        { id, actie: 'basis' | 'aanwezig' | 'punt' | 'puntweg' | 'schuif' | 'actie' | 'actieweg' | 'taak' | 'uitnodigen' | 'klaar' | 'heropen' | 'weg', … }
//   → { ok, verg }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  try {
    const b = (await leesJson(req)) ?? {}
    const k = await kijkerVan(payload, user)
    const r = b.actie === 'maak' ? await vergaderingMaken(payload, user, k, b) : await vergaderingDoen(payload, user, k, b)
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
