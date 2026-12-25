import { authUser } from '@/lib/api-auth'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { verdeel, zetCoach } from '@/lib/ploegen-verdelen-server'
import { leesbareFout } from '@/lib/route-uitkomst'

// Spelers en coaches over de ploegen verdelen (/club/ploegen, lib/ploegen-verdelen-server.ts).
//   POST { actie: 'verdeel', wissels: [{ speler, van, naar }] } → { ok, nieuwNummer }
//   POST { actie: 'coach', ploeg, coach, aan }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  try {
    const b = (await leesJson(req)) ?? {}
    const r = b.actie === 'verdeel' ? await verdeel(payload, user, b.wissels) : b.actie === 'coach' ? await zetCoach(payload, user, relId(b.ploeg), relId(b.coach), b.aan === true) : null
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
