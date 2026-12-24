import { authUser } from '@/lib/api-auth'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { antwoord } from '@/lib/wie-komt'

// Kom je? POST { matchId, playerId, antwoord: 'ja' | 'nee' | null } → { ok }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = await leesJson(req)
  const [matchId, playerId] = [relId(b?.matchId), relId(b?.playerId)]
  const a = b?.antwoord
  if (matchId == null || playerId == null || (a !== 'ja' && a !== 'nee' && a !== null)) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  try {
    const r = await antwoord(payload, user, matchId, playerId, a)
    return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
