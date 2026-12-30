import { authUser } from '@/lib/api-auth'
import { officialsNamen } from '@/lib/officials-namen'
import { isScheidsrechterVan } from '@/lib/opstelling-toegang'
import { getPayloadClient } from '@/lib/payload-client'

// GET: de namen die de scheidsrechter bij de officials kan kiezen, per ploeg (lib/officials-namen.ts).
export async function GET(req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const matchId = Number((await params).matchId)
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (!(await isScheidsrechterVan(payload, user, matchId))) return Response.json({ error: 'Enkel de scheidsrechter van deze wedstrijd.' }, { status: 403 })
  const namen = await officialsNamen(payload, matchId)
  return namen ? Response.json(namen, { headers: { 'Cache-Control': 'private, no-store' } }) : Response.json({ error: 'Wedstrijd niet gevonden.' }, { status: 404 })
}
