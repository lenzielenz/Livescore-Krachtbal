import { authUser } from '@/lib/api-auth'
import { clubMet } from '@/lib/club-rechten'
import { leesJson, relId } from '@/lib/federatie-api'
import { aanvraagBehandelen } from '@/lib/lid-aanvraag'
import { documentMeegeven } from '@/lib/medisch-document'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Aanvraag goedkeuren (met een ploeg) of weigeren (teamId null). POST { id, teamId, later? } → { ok, playerId?, lidgeld?, document? }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const club = clubMet(await authUser(payload, req), 'leden')
  if (club == null) return Response.json({ error: 'Enkel de staf van de club.' }, { status: 403 })
  const b = await leesJson(req)
  const id = relId(b?.id)
  const teamId = relId(b?.teamId)
  if (id == null || (teamId == null && b?.teamId !== null)) return Response.json({ error: 'Kies een ploeg.' }, { status: 400 })
  try {
    const r = await aanvraagBehandelen(payload, club, id, teamId, b?.later === true)
    if (r.ok) return Response.json({ ...r, document: r.playerId != null ? await documentMeegeven(payload, r.playerId, basisUrl(req)) : null })
    return Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
