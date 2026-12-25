import { authUser } from '@/lib/api-auth'
import { MIME, TOONT } from '@/lib/documenten'
import { openDocument } from '@/lib/documenten-server'
import { relId } from '@/lib/federatie-api'
import { kijkerVan } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'

// Een document openen, enkel voor wie het mag zien (lib/documenten.ts magZien). Staat het nog enkel op
// krachtbal.be, dan halen we het hier één keer op; lukt dat niet, dan gaat de lezer naar de bron zelf.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  const r = await openDocument(payload, await kijkerVan(payload, user), relId((await params).id) ?? -1)
  if (!r) return new Response(user ? 'Niet gevonden.' : 'Log in om dit document te lezen.', { status: user ? 404 : 401 })
  if ('ga' in r) return Response.redirect(r.ga, 302)
  return new Response(new Uint8Array(r.data), {
    headers: {
      'Content-Type': MIME[r.ext],
      'Content-Disposition': `${TOONT.has(r.ext) ? 'inline' : 'attachment'}; filename="${r.naam.normalize('NFD').replace(/[^\x20-\x7E]/g, '')}"; filename*=UTF-8''${encodeURIComponent(r.naam)}`,
      'Cache-Control': 'private, no-cache',
      Vary: 'Cookie',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
