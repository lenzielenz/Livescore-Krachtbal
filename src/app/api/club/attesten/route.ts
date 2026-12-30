import { authUser } from '@/lib/api-auth'
import { blancoAfhandelen, type BlancoActie } from '@/lib/attest-club'
import { clubMet } from '@/lib/club-rechten'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Een blanco attest dat bij de club ligt afhandelen (lib/attest-club.ts). Enkel de staf, enkel haar eigen club.
//   POST { id, actie: 'toewijzen', playerId } → bij dat lid, en naar de federatie
//   POST { id, actie: 'federatie' }           → wij kennen dit lid niet
//   POST { id, actie: 'wissen' }              → mislukte of dubbele foto
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const club = clubMet(await authUser(payload, req), 'leden')
  if (club == null) return Response.json({ error: 'Enkel de staf van de club.' }, { status: 403 })
  const b = await leesJson(req)
  const id = relId(b?.id)
  const playerId = relId(b?.playerId)
  if (id == null) return Response.json({ error: 'Kies een attest.' }, { status: 400 })
  let actie: BlancoActie
  if (b?.actie === 'toewijzen') {
    if (playerId == null) return Response.json({ error: 'Kies het lid.' }, { status: 400 })
    actie = { actie: 'toewijzen', playerId }
  } else if (b?.actie === 'federatie' || b?.actie === 'wissen') actie = { actie: b.actie }
  else return Response.json({ error: 'Onbekende actie.' }, { status: 400 })
  try {
    const r = await blancoAfhandelen(payload, club, id, actie)
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
