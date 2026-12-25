import { leesJson, relId } from '@/lib/federatie-api'
import { leesbareFout } from '@/lib/route-uitkomst'
import { rondvraag } from '@/lib/sr-aanduiding'
import { srToegang } from '@/lib/sr-toegang'

// "Wie kan fluiten?" aan iedereen die een open wedstrijd kan nemen. POST { matchId } → { ok, gevraagd }
export async function POST(req: Request) {
  const t = await srToegang(req)
  if (t.fout) return t.fout
  const matchId = relId((await leesJson(req))?.matchId)
  if (matchId == null) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  try {
    const r = await rondvraag(t.payload, matchId)
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
