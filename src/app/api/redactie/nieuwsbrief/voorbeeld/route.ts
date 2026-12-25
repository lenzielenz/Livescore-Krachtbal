import { authUser } from '@/lib/api-auth'
import { relId } from '@/lib/federatie-api'
import { briefOnline } from '@/lib/nieuwsbrief-server'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { redactieVan } from '@/lib/redactie'

// De nieuwsbrief als mail, voor in een kader: GET ?id=12. Een concept ziet enkel wie eraan schrijft.
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const o = await briefOnline(payload, redactieVan(await authUser(payload, req)), relId(new URL(req.url).searchParams.get('id')) ?? -1, basisUrl(req))
  if (!o) return new Response('Niet gevonden.', { status: 404 })
  return new Response(o.html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-cache',
      Vary: 'Cookie',
      'X-Content-Type-Options': 'nosniff',
      // Enkel opmaak en beelden: er kan nooit een script in lopen.
      'Content-Security-Policy': "default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    },
  })
}
