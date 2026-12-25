import { authUser } from '@/lib/api-auth'
import { dateStrBE } from '@/lib/datetime'
import { relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { generateVerslagPdf } from '@/lib/submit/pdf-verslag'
import { verslagVoorPdf } from '@/lib/vergaderingen-server'

// Het verslag als PDF, telkens uit de vergadering gemaakt. GET ?id=12. Wie het mag zien: lib/documenten.ts magZien.
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  const d = await verslagVoorPdf(payload, user, relId(new URL(req.url).searchParams.get('id')) ?? -1)
  if (!d) return new Response(user ? 'Niet gevonden.' : 'Log in om dit verslag te lezen.', { status: user ? 404 : 401 })
  const naam = `Verslag ${d.wie} ${dateStrBE(new Date(d.datum))}.pdf`.replace(/[^\w .-]+/g, ' ').replace(/ +/g, ' ')
  return new Response(new Uint8Array(await generateVerslagPdf(d)), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${naam}"`, 'Cache-Control': 'private, no-cache', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' },
  })
}
