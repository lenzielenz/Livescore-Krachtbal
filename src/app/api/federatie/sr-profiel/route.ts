import { leesJson, relId } from '@/lib/federatie-api'
import { geocodePlaats } from '@/lib/geocode'
import { leesProfiel } from '@/lib/sr-beschikbaarheid-server'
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
  const profiel = leesProfiel(body.profiel as Record<string, unknown>)
  if (profiel.beperkt && profiel.terreinen.length === 0) {
    return Response.json({ error: 'Kies minstens één terrein, of zet het op "Overal".' }, { status: 400 })
  }
  try {
    const official = await payload.findByID({ collection: 'officials', id: officialId, depth: 0, disableErrors: true, overrideAccess: true })
    if (!official) return Response.json({ error: 'Scheidsrechter niet gevonden.' }, { status: 404 })
    if (!profiel.plaats) {
      profiel.lat = null
      profiel.lng = null
    } else if (profiel.lat == null || profiel.lng == null) {
      const c = await geocodePlaats(profiel.plaats)
      profiel.lat = c?.lat ?? null
      profiel.lng = c?.lng ?? null
    }
    const al = (await payload.find({ collection: 'sr-profielen', where: { official: { equals: officialId } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
    if (al) await payload.update({ collection: 'sr-profielen', id: al.id, data: profiel, overrideAccess: true })
    else await payload.create({ collection: 'sr-profielen', data: { official: officialId, ...profiel }, overrideAccess: true })
    return Response.json({ ok: true, profiel })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
