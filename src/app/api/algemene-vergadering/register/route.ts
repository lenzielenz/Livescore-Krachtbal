import { authUser } from '@/lib/api-auth'
import { registerVoorPdf } from '@/lib/algemene-vergadering-server'
import { getPayloadClient } from '@/lib/payload-client'
import { generateVerslagPdf } from '@/lib/submit/pdf-verslag'

/** Het register van de besluiten als PDF (Statuten art. 15): voor de federatie en de werkende leden. */
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const id = Number(new URL(req.url).searchParams.get('id')) || 0
  const d = await registerVoorPdf(payload, user, id)
  if (!d) return Response.json({ error: 'Niet gevonden.' }, { status: 404 })
  return new Response(Buffer.from(await generateVerslagPdf(d)), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="besluiten-${id}.pdf"` } })
}
