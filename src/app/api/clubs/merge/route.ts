import { hasRole, isFederationLevel } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { clubsSamenvoegen } from '@/lib/clubs-samenvoegen'
import { getPayloadClient } from '@/lib/payload-client'

// Twee clubs handmatig samenvoegen (enkel federatie/admin). Voor dubbels die te verschillend
// geschreven zijn voor de automatische opkuis (bv. "KBC St. Michiels" vs "Sint-Michiels").
// Alles van de bron verhuist naar de doelclub (zie lib/clubs-samenvoegen.ts); daarna wordt de bron
// verwijderd.
export async function POST(req: Request) {
  let body: { fromClubId?: number; intoClubId?: number }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Ongeldige JSON' }, { status: 400 })
  }
  const from = Number(body.fromClubId)
  const into = Number(body.intoClubId)
  if (!Number.isFinite(from) || !Number.isFinite(into)) return Response.json({ error: 'Ongeldige club(s).' }, { status: 400 })
  if (from === into) return Response.json({ error: 'Kies twee verschillende clubs.' }, { status: 400 })

  try {
    const payload = await getPayloadClient()
    const user = await authUser(payload, req)
    if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
    if (!isFederationLevel(user) && !hasRole(user, 'federatie')) {
      return Response.json({ error: 'Enkel federatie/admin.' }, { status: 403 })
    }

    const [bron, doel] = await Promise.all([from, into].map((id) => payload.findByID({ collection: 'clubs', id, depth: 0, disableErrors: true, overrideAccess: true })))
    if (!bron || !doel) return Response.json({ error: 'Deze club bestaat niet (meer).' }, { status: 404 })
    const { ploegen: movedTeams } = await clubsSamenvoegen(payload, from, into)

    return Response.json({ ok: true, movedTeams })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
