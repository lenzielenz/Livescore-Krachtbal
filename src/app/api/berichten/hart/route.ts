import { authUser } from '@/lib/api-auth'
import { hoortErbij, leef, ongelezen } from '@/lib/berichten'
import { leesJson, relId } from '@/lib/federatie-api'
import { zoalsBekeken } from '@/lib/kijkmodus'
import { getPayloadClient } from '@/lib/payload-client'

// Teken van leven, elke minuut zolang het platform in beeld is. POST { stil? } → { ongelezen, stil? }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = zoalsBekeken(await authUser(payload, req), req)
  const id = relId(user?.id)
  if (!user || id == null) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (!(await hoortErbij(payload, user))) return Response.json({ ongelezen: 0 })
  const b = await leesJson(req)
  await leef(payload, id, typeof b?.stil === 'boolean' ? b.stil : undefined)
  return Response.json({ ongelezen: await ongelezen(payload, user) })
}
