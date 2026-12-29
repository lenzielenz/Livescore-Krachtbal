import { authUser } from '@/lib/api-auth'
import { type AvActie, avActie, avMaken, laadAv } from '@/lib/algemene-vergadering-server'
import { leesJson } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

const ACTIES = new Set<string>(['basis', 'lid', 'lidweg', 'punt', 'puntweg', 'schuif', 'oproepen', 'starten', 'aanwezig', 'stemopen', 'stemdicht', 'voorzitter', 'opnieuw', 'sluiten', 'boetes', 'weg', 'komt', 'volmacht', 'stem', 'voorstel'] satisfies AvActie[])

// De algemene vergadering (rechten en regels: lib/algemene-vergadering-server.ts).
//   GET  ?id=3                → { av } zoals deze persoon ze mag zien
//   POST { actie: 'maak', … } → { id }   ·   POST { id, actie, … } → { av }
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const av = await laadAv(payload, user, Number(new URL(req.url).searchParams.get('id')) || 0)
  return av ? Response.json({ av }, { headers: { 'Cache-Control': 'no-store' } }) : Response.json({ error: 'Niet gevonden.' }, { status: 404 })
}

export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  try {
    const b = (await leesJson(req)) ?? {}
    if (b.actie === 'maak') {
      const r = await avMaken(payload, user, b)
      return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
    }
    const id = Number(b.id)
    if (!(id > 0) || !ACTIES.has(String(b.actie))) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    const r = await avActie(payload, user, id, b.actie as AvActie, b)
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status })
    return Response.json({ ok: true, av: r.weg ? null : await laadAv(payload, user, id) })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
