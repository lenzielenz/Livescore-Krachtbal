import { leesJson, relId } from '@/lib/federatie-api'
import { meld } from '@/lib/meldingen'
import { isDag, weekendLabel } from '@/lib/sr-beschikbaarheid'
import { srToegang } from '@/lib/sr-toegang'

// "Vul je beschikbaarheid in": een melding (🔔 + push) aan de scheidsrechters die voor een weekend nog
// niets doorgaven. POST { zaterdag, officialIds } → { ok, verwittigd }
export async function POST(req: Request) {
  const t = await srToegang(req)
  if (t.fout) return t.fout
  const { payload } = t
  const body = await leesJson(req)
  const ids = Array.isArray(body?.officialIds) ? body.officialIds.map(relId).filter((x): x is number => x != null) : []
  if (!isDag(body?.zaterdag) || !ids.length || ids.length > 500) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  try {
    const officials = await payload.find({ collection: 'officials', where: { and: [{ id: { in: ids } }, { type: { equals: 'scheidsrechter' } }] }, depth: 0, limit: 500, overrideAccess: true })
    const verwittigd = await meld(payload, officials.docs.map((o) => relId(o.user)), {
      titel: '🗓️ Wanneer kan je fluiten?',
      tekst: `Vul je beschikbaarheid in voor ${weekendLabel(body.zaterdag)}. Het is zo gebeurd.`,
      url: '/scheidsrechter/portaal?tab=beschikbaar',
    })
    return Response.json({ ok: true, verwittigd })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
