import { authUser } from '@/lib/api-auth'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { antwoordTraining } from '@/lib/training-komt'
import { antwoord } from '@/lib/wie-komt'

// Kom je? POST { matchId, playerId, antwoord: 'ja' | 'nee' | null } → { ok }
// Voor een training: { urenId, datum, playerId, antwoord }.
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = await leesJson(req)
  const [matchId, urenId, playerId] = [relId(b?.matchId), relId(b?.urenId), relId(b?.playerId)]
  const a = b?.antwoord
  if ((matchId == null && urenId == null) || playerId == null || (a !== 'ja' && a !== 'nee' && a !== null)) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  try {
    const r = matchId != null ? await antwoord(payload, user, matchId, playerId, a) : await antwoordTraining(payload, user, urenId!, String(b?.datum), playerId, a)
    return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
