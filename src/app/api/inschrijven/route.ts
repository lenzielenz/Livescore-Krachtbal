import { leesJson, relId } from '@/lib/federatie-api'
import { aanvraagIndienen } from '@/lib/lid-aanvraag'
import { getPayloadClient } from '@/lib/payload-client'
import { clientIp, rateLimit } from '@/lib/sse-hub'

// Online lid worden, zonder login. POST { clubId, …gegevens } → { ok }. Maakt enkel een aanvraag: pas als
// de club goedkeurt, bestaat het lid.
export async function POST(req: Request) {
  if (!rateLimit(`inschrijven:${clientIp(req)}`, 10, 600_000)) return Response.json({ error: 'Even wachten en dan opnieuw proberen.' }, { status: 429 })
  const b = await leesJson(req)
  const clubId = relId(b?.clubId)
  if (!b || clubId == null) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  // Onzichtbaar veld: enkel een robot vult het in.
  if (b.website) return Response.json({ ok: true })
  try {
    const r = await aanvraagIndienen(await getPayloadClient(), clubId, b)
    return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status })
  } catch {
    return Response.json({ error: 'Niet gelukt. Probeer opnieuw.' }, { status: 500 })
  }
}
