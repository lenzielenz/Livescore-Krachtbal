import { authUser } from '@/lib/api-auth'
import { MAX_DOC_BYTES } from '@/lib/documenten'
import { documentDoen, documentOpladen } from '@/lib/documenten-server'
import { leesJson } from '@/lib/federatie-api'
import { kijkerVan } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Documenten beheren (lib/documenten-server.ts), voor de clubstaf, de federatie en de comités.
//   POST multipart: bestand + titel, soort, van ('club' | 'federatie'), orgaan, datum, zicht   opladen
//   POST json: { id, actie: 'wijzig' | 'weg', … }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  try {
    const k = await kijkerVan(payload, user)
    let r
    if (req.headers.get('content-type')?.startsWith('multipart/')) {
      // Weigeren voor het hele bestand in het geheugen staat (de rand is voor de andere velden).
      if (Number(req.headers.get('content-length') ?? 0) > MAX_DOC_BYTES + 100_000) return Response.json({ error: 'Dit bestand is te groot (max. 20 MB).' }, { status: 413 })
      const form = await req.formData().catch(() => null)
      const bestand = form?.get('bestand')
      if (!form || !(bestand instanceof File)) return Response.json({ error: 'Kies een bestand.' }, { status: 400 })
      r = await documentOpladen(payload, user, k, Object.fromEntries([...form].filter(([, v]) => typeof v === 'string')), bestand)
    } else r = await documentDoen(payload, k, (await leesJson(req)) ?? {})
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
