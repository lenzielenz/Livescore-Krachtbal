import { authUser } from '@/lib/api-auth'
import { leesJson } from '@/lib/federatie-api'
import { abonneesDoen } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'
import { redactieVan } from '@/lib/redactie'
import { leesbareFout } from '@/lib/route-uitkomst'

// De adressen van een nieuwsbrief: POST { van, actie: 'erbij', tekst, zelfGevraagd } of { van, actie: 'weg', id }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const r = redactieVan(user)
  if (!r) return Response.json({ error: 'Dit mag je niet.' }, { status: 403 })
  try {
    const u = await abonneesDoen(payload, r, (await leesJson(req)) ?? {})
    if (!u) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return u.ok ? Response.json(u) : Response.json({ error: u.error }, { status: u.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
