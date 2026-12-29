import { userOfficialId } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { authUser } from '@/lib/api-auth'
import { getPayloadClient } from '@/lib/payload-client'
import { type LoopbaanActie, loopbaanActie, mijnLoopbaan, opleidingBeeld, teBeoordelen } from '@/lib/sr-loopbaan-server'
import { magScheidsrechtersVerdelen } from '@/lib/sr-toegang'

const ACTIES = new Set(['kandidaat', 'examen', 'instellen', 'brevet', 'evalueren', 'seizoen', 'boete'])

// Opleiding en brevet van scheidsrechters (lib/sr-loopbaan-server.ts):
//   GET ?q=naam            leden zoeken om de opleiding te starten (het comité)
//   GET ?wedstrijden=12    wat scheidsrechter 12 floot en nog niet beoordeeld is (het comité)
//   POST { actie, … }      wie wat mag, bepaalt loopbaanActie; antwoordt met het nieuwe beeld van dat scherm
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  if (!(await magScheidsrechtersVerdelen(payload, await authUser(payload, req)))) return Response.json({ error: 'Enkel het scheidsrechterscomité.' }, { status: 403 })
  const p = new URL(req.url).searchParams
  const van = Number(p.get('wedstrijden'))
  if (van > 0) return Response.json({ wedstrijden: await teBeoordelen(payload, [van], null) })
  const q = (p.get('q') ?? '').trim().slice(0, 60)
  if (q.length < 2) return Response.json({ leden: [] })
  const res = await payload.find({ collection: 'players', where: { and: [...q.split(/\s+/).map((w) => ({ name: { like: w } })), competitionWhere()] }, select: { name: true, club: true }, depth: 1, limit: 12, sort: 'name', overrideAccess: true })
  return Response.json({ leden: res.docs.map((x) => ({ id: Number(x.id), naam: String(x.name), club: x.club && typeof x.club === 'object' ? String(x.club.name) : '' })) })
}

export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  if (!ACTIES.has(String(b.actie))) return Response.json({ error: 'Onbekende actie.' }, { status: 400 })
  try {
    const r = await loopbaanActie(payload, user, b.actie as LoopbaanActie, b)
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status })
    const mij = Number(userOfficialId(user)) || null
    if (b.scherm === 'portaal') return Response.json({ ok: true, mijn: mij != null ? await mijnLoopbaan(payload, mij) : null })
    return Response.json({ ok: true, id: r.id, beeld: (await magScheidsrechtersVerdelen(payload, user)) ? await opleidingBeeld(payload, user) : null })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
