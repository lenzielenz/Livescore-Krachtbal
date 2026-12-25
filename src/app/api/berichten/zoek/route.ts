import { authUser } from '@/lib/api-auth'
import { tegenstanders, zoek } from '@/lib/berichten'
import { getPayloadClient } from '@/lib/payload-client'
import { rateLimit } from '@/lib/sse-hub'

// Wie kan ik schrijven? GET ?q=jan → { mensen, ploegen }. Zonder q: wie online is en de volgende tegenstanders.
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (!rateLimit(`chat-zoek:${user.id}`, 60, 60_000)) return Response.json({ error: 'Even wachten.' }, { status: 429 })
  const q = new URL(req.url).searchParams.get('q') ?? ''
  const uit = await zoek(payload, user, q)
  return Response.json(q.trim() ? uit : { ...uit, ploegen: await tegenstanders(payload, user) })
}
