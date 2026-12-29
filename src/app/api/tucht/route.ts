import { authUser, isFederationLevel } from '@/lib/api-auth'
import { competitionWhere } from '@/lib/analyse-access'
import { getPayloadClient } from '@/lib/payload-client'
import { tuchtActie, type TuchtActie, zaakBeeld, zaakOpenen } from '@/lib/tucht-server'

const ACTIES = new Set(['uitnodigen', 'verschenen', 'tussentijds', 'beslissen', 'verweer', 'beroep', 'waarborg', 'sluiten'])

/** Spelers zoeken om een zaak te openen (enkel de federatie): GET ?q=naam. */
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  if (!isFederationLevel(await authUser(payload, req))) return Response.json({ error: 'Enkel de federatie.' }, { status: 403 })
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 60)
  if (q.length < 2) return Response.json({ leden: [] })
  const res = await payload.find({ collection: 'players', where: { and: [...q.split(/\s+/).map((w) => ({ name: { like: w } })), competitionWhere()] }, select: { name: true, club: true }, depth: 1, limit: 12, sort: 'name', overrideAccess: true })
  return Response.json({ leden: res.docs.map((p) => ({ id: Number(p.id), naam: String(p.name), club: p.club && typeof p.club === 'object' ? String(p.club.name) : '' })) })
}

// Tucht (lib/tucht-server.ts). POST { actie, id, … }; wie wat mag, bepaalt tuchtActie. Antwoordt met het nieuwe beeld.
//   openen { speler | naam, club, feiten, orgaan }   de federatie
//   uitnodigen { op, plaats } · verschenen { antwoord } · tussentijds { aan } · beslissen { … } · waarborg · sluiten
//   verweer { tekst } · beroep { reden }             de betrokkene, zijn ouder of zijn club
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  try {
    if (b.actie === 'openen') {
      const r = await zaakOpenen(payload, user, b)
      return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
    }
    if (!ACTIES.has(String(b.actie))) return Response.json({ error: 'Onbekende actie.' }, { status: 400 })
    const id = Number(b.id)
    const r = await tuchtActie(payload, user, id, b.actie as TuchtActie, b)
    return r.ok ? Response.json({ ok: true, zaak: await zaakBeeld(payload, user, id) }) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
