import { hasRole, isFederationLevel } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { BEKER_URL_DEFAULT, parseBekerHtml } from '@/lib/beker-import'
import { pasBekerToe } from '@/lib/beker-toepassen'
import { haalFederatiePagina } from '@/lib/federatie-fetch'
import { getPayloadClient } from '@/lib/payload-client'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// De bekerloting ophalen bij de federatie en op onze kalender zetten (lib/beker-toepassen.ts).
// Standaard PREVIEW: er wordt niets weggeschreven tot je { commit: true } meegeeft.
// Enkel federatie/admin.
export async function POST(req: Request) {
  let body: { url?: string; commit?: boolean } = {}
  try {
    body = (await req.json()) as { url?: string; commit?: boolean }
  } catch {
    // Lege body = preview van de standaardpagina.
  }

  try {
    const payload = await getPayloadClient()
    const user = await authUser(payload, req)
    if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
    if (!isFederationLevel(user) && !hasRole(user, 'federatie')) {
      return Response.json({ error: 'Enkel federatie/admin mag de bekerloting ophalen.' }, { status: 403 })
    }

    const url = (body.url ?? process.env.FEDERATIE_BEKER_URL ?? BEKER_URL_DEFAULT).trim()
    const opgehaald = await haalFederatiePagina(url)
    if (opgehaald.status >= 400) {
      return Response.json({ error: `De federatiesite antwoordde met ${opgehaald.status}.` }, { status: 502 })
    }
    const rijen = parseBekerHtml(opgehaald.html)
    const rapport = await pasBekerToe(payload, rijen, { commit: body.commit === true })
    return Response.json({ ok: true, url: opgehaald.url, commit: body.commit === true, ...rapport })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
