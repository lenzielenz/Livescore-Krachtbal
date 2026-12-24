import { hasRole, userOfficialId } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { bewaarBeschikbaarheid, botsingen, leesDagen, meldBotsingen } from '@/lib/sr-beschikbaarheid-server'
import { magScheidsrechtersVerdelen } from '@/lib/sr-toegang'

// Beschikbaarheid doorgeven:
//   POST { dagen: [{ dag, voormiddag?, namiddag?, avond?, opmerking? }], officialId? } → { ok, botsingen }
// Een scheidsrechter enkel voor zichzelf; de verantwoordelijke ook voor een ander (officialId).
// Zegt een scheidsrechter 'nee' voor een wedstrijd die hij al kreeg, dan hoort de verantwoordelijke het.
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const body = await leesJson(req)
  const eigen = relId(userOfficialId(user))
  const doel = relId(body?.officialId) ?? eigen
  const zelf = doel != null && doel === eigen && hasRole(user, 'scheidsrechter')
  if (!zelf && !(await magScheidsrechtersVerdelen(payload, user))) {
    return Response.json({ error: 'Je kan enkel je eigen beschikbaarheid invullen.' }, { status: 403 })
  }
  if (doel == null) return Response.json({ error: 'Je account is niet gekoppeld aan een scheidsrechtersdossier.' }, { status: 400 })
  const invoer = leesDagen(body?.dagen)
  if ('fout' in invoer) return Response.json({ error: invoer.fout }, { status: 400 })

  try {
    const official = await payload.findByID({ collection: 'officials', id: doel, depth: 0, disableErrors: true, overrideAccess: true })
    if (!official) return Response.json({ error: 'Scheidsrechter niet gevonden.' }, { status: 404 })
    await bewaarBeschikbaarheid(payload, doel, invoer.dagen)
    const lijst = await botsingen(payload, doel, invoer.dagen)
    if (zelf) await meldBotsingen(payload, doel, lijst).catch(() => null)
    return Response.json({ ok: true, botsingen: lijst })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
