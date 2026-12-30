import { authUser } from '@/lib/api-auth'
import { vraagLid } from '@/lib/intake-server'
import { getPayloadClient } from '@/lib/payload-client'

// Wie enkel een club koos, vraagt die club om lid te worden. POST → { ok }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const r = await vraagLid(payload, user)
  return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
}
