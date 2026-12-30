import { leesJson, relId } from '@/lib/federatie-api'
import { geocodePlaats } from '@/lib/geocode'
import { bewaarProfiel, laadProfielen, leesProfiel } from '@/lib/sr-beschikbaarheid-server'
import { srToegang } from '@/lib/sr-toegang'

// De afspraken met één scheidsrechter (vervoer, vertrekplaats, terreinen, clubs, reeksen, maximum):
//   GET  ?plaats=Torhout          → { lat, lng } of { lat: null, lng: null } — om de afstanden te tonen vóór het bewaren
//   POST { officialId, profiel }  → { ok, profiel }
export async function GET(req: Request) {
  const t = await srToegang(req)
  if (t.fout) return t.fout
  const plaats = (new URL(req.url).searchParams.get('plaats') ?? '').trim().slice(0, 80)
  if (plaats.length < 2) return Response.json({ error: 'Geef een plaats.' }, { status: 400 })
  return Response.json((await geocodePlaats(plaats)) ?? { lat: null, lng: null })
}

export async function POST(req: Request) {
  const t = await srToegang(req)
  if (t.fout) return t.fout
  const { payload } = t
  const body = await leesJson(req)
  const officialId = relId(body?.officialId)
  if (officialId == null || !body?.profiel || typeof body.profiel !== 'object') return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  try {
    const official = await payload.findByID({ collection: 'officials', id: officialId, depth: 0, disableErrors: true, overrideAccess: true })
    if (!official) return Response.json({ error: 'Scheidsrechter niet gevonden.' }, { status: 404 })
    // Wanneer hij het zelf invulde, blijft staan: dat verandert enkel hijzelf.
    const zelfOp = (await laadProfielen(payload)).get(officialId)?.zelfOp ?? null
    const r = await bewaarProfiel(payload, officialId, { ...leesProfiel(body.profiel as Record<string, unknown>), zelfOp })
    if ('fout' in r) return Response.json({ error: r.fout }, { status: 400 })
    return Response.json({ ok: true, profiel: r.profiel })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
