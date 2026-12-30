import { hasRole, userOfficialId } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { dateStrBE } from '@/lib/datetime'
import { leesJson, relId } from '@/lib/federatie-api'
import { geocodePlaats } from '@/lib/geocode'
import { meldEenmalig } from '@/lib/meldingen'
import { getPayloadClient } from '@/lib/payload-client'
import { bewaarProfiel, laadProfielen, leesProfiel } from '@/lib/sr-beschikbaarheid-server'
import { LEEG_PROFIEL } from '@/lib/scheidsrechter-planning'
import { srVerantwoordelijken } from '@/lib/sr-toegang'

// De scheidsrechter vult zijn eigen voorkeuren in: vervoer, vertrekplaats, hoe ver of welke clubs, en hoeveel per dag.
//   GET  ?plaats=Torhout  → { lat, lng }
//   POST { profiel }      → { ok, profiel }
// Wat de verantwoordelijke afsprak (clubs die hij niet fluit, reeksen, interne notitie), blijft staan en gaat niet mee terug.
const wie = async (req: Request) => {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  const officialId = relId(userOfficialId(user))
  if (!user) return { fout: Response.json({ error: 'Niet ingelogd.' }, { status: 401 }) }
  if (!hasRole(user, 'scheidsrechter') || officialId == null) return { fout: Response.json({ error: 'Je account is niet gekoppeld aan een scheidsrechtersdossier.' }, { status: 403 }) }
  return { payload, user, officialId }
}

export async function GET(req: Request) {
  const t = await wie(req)
  if (t.fout) return t.fout
  const plaats = (new URL(req.url).searchParams.get('plaats') ?? '').trim().slice(0, 80)
  if (plaats.length < 2) return Response.json({ error: 'Geef een plaats.' }, { status: 400 })
  return Response.json((await geocodePlaats(plaats)) ?? { lat: null, lng: null })
}

export async function POST(req: Request) {
  const t = await wie(req)
  if (t.fout) return t.fout
  const { payload, officialId } = t
  const body = await leesJson(req)
  if (!body?.profiel || typeof body.profiel !== 'object') return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  const al = (await laadProfielen(payload)).get(officialId) ?? LEEG_PROFIEL
  const { vervoer, plaats, lat, lng, beperkt, terreinen, maxKm, maxPerDag } = leesProfiel(body.profiel as Record<string, unknown>)
  const r = await bewaarProfiel(payload, officialId, { ...al, vervoer, plaats, lat, lng, beperkt, terreinen, maxKm, maxPerDag, zelfOp: new Date().toISOString() })
  if ('fout' in r) return Response.json({ error: r.fout }, { status: 400 })
  const official = await payload.findByID({ collection: 'officials', id: officialId, depth: 0, disableErrors: true, overrideAccess: true })
  await meldEenmalig(payload, await srVerantwoordelijken(payload), {
    titel: `${String(official?.name ?? 'Een scheidsrechter')} paste zijn voorkeuren aan`,
    url: '/beheer/scheidsrechters?tab=scheidsrechters',
    sleutel: `sr-profiel|${officialId}|${dateStrBE()}`,
  }).catch(() => 0)
  return Response.json({ ok: true, profiel: { ...r.profiel, nietClubs: [], reeksen: [], notitie: '' } })
}
