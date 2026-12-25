import { authUser } from '@/lib/api-auth'
import { leesJson } from '@/lib/federatie-api'
import { briefDoen } from '@/lib/nieuwsbrief-server'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { redactieVan } from '@/lib/redactie'
import { leesbareFout } from '@/lib/route-uitkomst'

// De nieuwsbrief opmaken en versturen (lib/nieuwsbrief-server.ts).
//   POST { actie: 'maak', van } of { id, actie: 'bewaar' | 'proef' | 'verstuur' | 'online' | 'weg', … } → { ok, brief }
//   'verstuur' stuurt hoogstens 500 mails; staat `brief.status` daarna nog op 'bezig', vraag het dan opnieuw.
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const r = redactieVan(user)
  if (!r) return Response.json({ error: 'Dit mag je niet.' }, { status: 403 })
  try {
    const u = await briefDoen(payload, user, r, (await leesJson(req)) ?? {}, basisUrl(req))
    if (!u) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return u.ok ? Response.json(u) : Response.json({ error: u.error }, { status: u.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
