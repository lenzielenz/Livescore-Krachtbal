import { leesJson, relId } from '@/lib/federatie-api'
import { leesbareFout } from '@/lib/route-uitkomst'
import { aanduiden } from '@/lib/sr-aanduiding'
import { srToegang } from '@/lib/sr-toegang'

// De verdeling van de scheidsrechters bewaren (vanuit /beheer/scheidsrechters).
//   POST { toewijzingen: [{ matchId, officialId | null }] } → { ok, gewijzigd }
// Regels en meldingen: lib/sr-aanduiding.ts.
export async function POST(req: Request) {
  const t = await srToegang(req)
  if (t.fout) return t.fout
  const body = await leesJson(req)
  const lijst = (Array.isArray(body?.toewijzingen) ? (body.toewijzingen as { matchId?: unknown; officialId?: unknown }[]) : [])
    .map((x) => ({ matchId: Number(x.matchId), officialId: relId(x.officialId) }))
    .filter((x) => Number.isInteger(x.matchId))
  if (!lijst.length) return Response.json({ error: 'Niets om te bewaren.' }, { status: 400 })
  if (lijst.length > 500) return Response.json({ error: 'Te veel in één keer (max 500).' }, { status: 400 })
  try {
    const r = await aanduiden(t.payload, lijst)
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
