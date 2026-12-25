import { authUser } from '@/lib/api-auth'
import { getPayloadClient } from '@/lib/payload-client'
import { seizoenActie, type SeizoenActie } from '@/lib/seizoen-server'

// Het seizoen afsluiten (lib/seizoen-server.ts). POST { seizoen, actie, … }: kampioen, naar, weigert, test,
// test-weg, vastleggen, heropenen, doorschuiven. Enkel de federatie; antwoordt met het nieuwe beeld.
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const body = (await req.json().catch(() => ({}))) as { seizoen?: string } & SeizoenActie
  try {
    const r = await seizoenActie(payload, user, String(body.seizoen ?? ''), body)
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
