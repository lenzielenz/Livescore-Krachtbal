import { authUser } from '@/lib/api-auth'
import { fotoVan } from '@/lib/berichten'
import { relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'

// Een foto uit een gesprek, enkel voor wie erbij hoort. GET ?g=ploeg:12&id=99
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return new Response('Niet ingelogd.', { status: 401 })
  const q = new URL(req.url).searchParams
  const foto = await fotoVan(payload, user, q.get('g') ?? '', relId(q.get('id')) ?? -1)
  if (!foto) return new Response('Niet gevonden.', { status: 404 })
  // Privé en kort: wie uit het gesprek gaat, ziet ze niet meer.
  return new Response(new Uint8Array(foto), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff' } })
}
