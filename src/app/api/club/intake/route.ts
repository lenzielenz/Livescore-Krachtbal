import { authUser } from '@/lib/api-auth'
import { clubMet } from '@/lib/club-rechten'
import { leesJson } from '@/lib/federatie-api'
import { speeltNiet, wordLid, wordSpeler } from '@/lib/intake-server'
import { documentMeegeven } from '@/lib/medisch-document'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Een nieuw lid aan de balie (lib/intake-server.ts). Eerst lid, daarna speler.
//   POST { stap: 'lid', voornaam, achternaam, birthDate, account? }                          → { ok, id }
//   POST { stap: 'speler', id, geslacht, teamId, later?, email?, ouderEmail?, telefoon? }            → { ok, id, lidgeld, document }
//   POST { stap: 'speelt-niet', id }                                                         → { ok, id }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const club = clubMet(await authUser(payload, req), 'leden')
  if (club == null) return Response.json({ error: 'Enkel de staf van de club.' }, { status: 403 })
  try {
    const b = (await leesJson(req)) ?? {}
    const r = b.stap === 'lid' ? await wordLid(payload, club, b) : b.stap === 'speler' ? await wordSpeler(payload, club, b) : b.stap === 'speelt-niet' ? await speeltNiet(payload, club, b.id) : null
    if (!r) return Response.json({ error: 'Onbekende stap.' }, { status: 400 })
    if (!r.ok) return Response.json({ error: r.error, ...('code' in r ? { code: r.code } : {}) }, { status: r.status })
    return Response.json(b.stap === 'speler' ? { ...r, document: await documentMeegeven(payload, r.id, basisUrl(req)) } : r)
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
