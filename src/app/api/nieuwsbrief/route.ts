import { authUser } from '@/lib/api-auth'
import { leesJson } from '@/lib/federatie-api'
import { abonneeZet, inschrijven } from '@/lib/nieuwsbrief-server'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { clientIp, rateLimit } from '@/lib/sse-hub'

// Voor de lezer, zonder login: POST { email, club } inschrijven; { t, actie: 'bevestig' | 'uit' } met de link uit de mail.
export async function POST(req: Request) {
  if (!rateLimit(`nieuwsbrief:${clientIp(req)}`, 10, 10 * 60_000)) return Response.json({ error: 'Even geduld. Probeer over 10 minuten opnieuw.' }, { status: 429 })
  const payload = await getPayloadClient()
  try {
    const b = (await leesJson(req)) ?? {}
    if (b.actie === 'bevestig' || b.actie === 'uit') {
      const ok = await abonneeZet(payload, b.t, b.actie === 'uit' ? 'uit' : 'actief')
      return ok ? Response.json({ ok: true }) : Response.json({ error: 'Deze link werkt niet meer. Schrijf je opnieuw in.' }, { status: 404 })
    }
    const u = await inschrijven(payload, (await authUser(payload, req)) as { email?: unknown } | null, { email: b.email, club: b.club }, basisUrl(req))
    return u.ok ? Response.json(u) : Response.json({ error: u.error }, { status: u.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
