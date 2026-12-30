import { authUser } from '@/lib/api-auth'
import { leesJson } from '@/lib/federatie-api'
import { intake } from '@/lib/intake-server'
import { stafClub } from '@/lib/lidgeld-server'
import { documentMeegeven } from '@/lib/medisch-document'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Een nieuwe speler inschrijven aan de balie (lib/intake-server.ts).
//   POST { voornaam, achternaam, birthDate, geslacht, teamId, email?, ouderEmail?, telefoon? } → { ok, id, lidgeld, document }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const club = stafClub(await authUser(payload, req))
  if (club == null) return Response.json({ error: 'Enkel de staf van de club.' }, { status: 403 })
  try {
    const r = await intake(payload, club, (await leesJson(req)) ?? {})
    if (r.ok) return Response.json({ ...r, document: await documentMeegeven(payload, r.id, basisUrl(req)) })
    return Response.json({ error: r.error, ...('code' in r ? { code: r.code } : {}) }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
