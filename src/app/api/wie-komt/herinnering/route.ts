import { authUser } from '@/lib/api-auth'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { herinner } from '@/lib/wie-komt'

// De coach herinnert wie nog niet antwoordde: POST { matchId, teamId } → { ok, verwittigd }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = await leesJson(req)
  const [matchId, teamId] = [relId(b?.matchId), relId(b?.teamId)]
  if (matchId == null || teamId == null) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  const verwittigd = await herinner(payload, user, matchId, teamId)
  if (verwittigd == null) return Response.json({ error: 'Enkel voor je eigen ploeg.' }, { status: 403 })
  return Response.json({ ok: true, verwittigd })
}
