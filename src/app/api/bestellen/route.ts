import { authUser } from '@/lib/api-auth'
import { leesJson } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { clientIp, rateLimit } from '@/lib/sse-hub'
import { bestel } from '@/lib/winkel-server'

// Ballen bestellen (lib/winkel-server.ts), ook zonder account.
//   POST { aantallen: { code: n }, naam, email, telefoon, levering, adres, opmerking, voorClub } → { nummer, betaal }
export async function POST(req: Request) {
  if (!rateLimit(`bestel:${clientIp(req)}`, 6, 10 * 60_000)) return Response.json({ error: 'Even geduld. Probeer over 10 minuten opnieuw.' }, { status: 429 })
  const payload = await getPayloadClient()
  try {
    const r = await bestel(payload, await authUser(payload, req), (await leesJson(req)) ?? {})
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
