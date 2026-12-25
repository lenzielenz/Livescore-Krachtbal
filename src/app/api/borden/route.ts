import { authUser } from '@/lib/api-auth'
import { bordDoen, bordMaken, laadBord } from '@/lib/borden'
import { leesJson } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Kanbanborden (rechten en regels: lib/borden.ts).
//   GET  ?id=12                                       het bord zoals het nu is
//   POST { actie: 'maak', naam, soort }
//        { bord, actie: 'instellen' | 'weg' | 'erbij' | 'zet' | 'wijzig' | 'kaartweg', … }
//   → { ok, bord }
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const id = Number(new URL(req.url).searchParams.get('id'))
  const bord = Number.isInteger(id) && id > 0 ? await laadBord(payload, user, id) : null
  return bord ? Response.json({ ok: true, bord }) : Response.json({ error: 'Dit bord bestaat niet meer.' }, { status: 404 })
}

export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  try {
    const b = (await leesJson(req)) ?? {}
    const r = b.actie === 'maak' ? await bordMaken(payload, user, b) : await bordDoen(payload, user, b)
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
