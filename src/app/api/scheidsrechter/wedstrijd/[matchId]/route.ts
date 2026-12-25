import { hasRole, isFederationLevel } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'
import { srDoen, type SrActie } from '@/lib/sr-aanduiding'

// Wat een scheidsrechter met een wedstrijd doet (regels en meldingen: lib/sr-aanduiding.ts).
//   POST { action: 'claim' }                        een vrije wedstrijd nemen
//        { action: 'akkoord' }                      bevestigen dat ik fluit
//        { action: 'release' }                      ik kan niet: de wedstrijd komt vrij
//        { action: 'handoff', targetOfficialId }    doorgeven aan iemand die kan
const lees = (b: Record<string, unknown> | null): SrActie | null => {
  const naar = relId(b?.targetOfficialId)
  switch (b?.action) {
    case 'claim':
      return { actie: 'nemen' }
    case 'akkoord':
      return { actie: 'akkoord' }
    case 'release':
      return { actie: 'kanniet' }
    case 'handoff':
      return naar != null ? { actie: 'doorgeven', naar } : null
  }
  return null
}

export async function POST(req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const id = Number((await params).matchId)
  if (!Number.isInteger(id)) return Response.json({ error: 'Ongeldige wedstrijd.' }, { status: 400 })
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (!isFederationLevel(user) && !hasRole(user, 'scheidsrechter')) return Response.json({ error: 'Enkel voor scheidsrechters.' }, { status: 403 })
  const a = lees(await leesJson(req))
  if (!a) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  try {
    const r = await srDoen(payload, user, id, a)
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
