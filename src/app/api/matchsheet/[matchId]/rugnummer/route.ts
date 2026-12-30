import { authUser, mayScoreMatch } from '@/lib/api-auth'
import { isScheidsrechterVan, magOpstellingVan } from '@/lib/opstelling-toegang'
import { getPayloadClient } from '@/lib/payload-client'
import { zetRugnummer } from '@/lib/blad-speler'
import { isSupportersMode } from '@/lib/score-mode'

// POST { side, player, rugnummer }: het rugnummer van één speler voor deze wedstrijd (lib/blad-speler.ts). Voor wie de
// opstelling maakt, voor de scheidsrechter, en in de federatieflow ook voor de aantekentafel. In de supportersmodus
// tekent elke ingelogde supporter aan: die blijft van het blad van de coach af.
export async function POST(req: Request, { params }: { params: Promise<{ matchId: string }> }) {
  const matchId = Number((await params).matchId)
  const body = (await req.json().catch(() => null)) as { side?: unknown; player?: unknown; rugnummer?: unknown } | null
  if (!body || !Number.isFinite(matchId)) return Response.json({ error: 'Ongeldige vraag.' }, { status: 400 })
  const kant = body.side === 'away' ? 'away' : 'home'
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const mag = (await magOpstellingVan(payload, user, matchId, kant)) || (!(await isSupportersMode(payload)) && (await mayScoreMatch(payload, user, matchId)))
  if (!mag) return Response.json({ error: 'Je kan enkel de nummers van je eigen ploeg aanpassen.' }, { status: 403 })
  const r = await zetRugnummer(payload, matchId, kant, Number(body.player), Number(body.rugnummer), await isScheidsrechterVan(payload, user, matchId))
  return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
}
