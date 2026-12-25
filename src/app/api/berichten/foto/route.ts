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
  // De browser vraagt het elke keer na (gedeelde club-pc, uit het gesprek gegaan), maar downloadt een foto maar één keer.
  const headers = { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-cache', Vary: 'Cookie', ETag: `"foto-${relId(q.get('id'))}"`, 'X-Content-Type-Options': 'nosniff' }
  if (req.headers.get('if-none-match') === headers.ETag) return new Response(null, { status: 304, headers })
  return new Response(new Uint8Array(foto), { headers })
}
