import { authUser } from '@/lib/api-auth'
import { clubMet } from '@/lib/club-rechten'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { antwoorden, opvragen, stoppen, vraagOpen } from '@/lib/verlengen'

// "Blijf je?" (regels: lib/verlengen.ts).
//   lid, ouder of staf: { playerId, antwoord: 'ja'|'nee', helpt?, nota?, telefoon?, straat?, postcode?, gemeente? }
//   enkel de staf:      { actie: 'vraag', seizoen, tegen } · { actie: 'herinner' } · { actie: 'stop' }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = (await leesJson(req)) ?? {}
  const playerId = relId(b.playerId)
  const club = clubMet(user, 'leden')
  if (b.actie && club == null) return Response.json({ error: 'Enkel de staf van de club.' }, { status: 403 })
  const doe = async () => {
    if (playerId != null && !b.actie) return antwoorden(payload, user, playerId, b)
    switch (b.actie) {
      case 'vraag':
        return opvragen(payload, club!, { seizoen: b.seizoen, tegen: b.tegen })
      case 'herinner':
        return { ok: true as const, verwittigd: await vraagOpen(payload, club!) }
      case 'stop':
        return stoppen(payload, club!)
    }
    return null
  }
  try {
    const r = await doe()
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
