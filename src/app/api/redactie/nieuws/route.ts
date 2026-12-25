import { authUser } from '@/lib/api-auth'
import { getPayloadClient } from '@/lib/payload-client'
import { MAX_FOTO, nieuwsDoen, redactieVan } from '@/lib/redactie'
import { leesbareFout } from '@/lib/route-uitkomst'

// Nieuws schrijven (lib/redactie.ts): de federatie, en de clubstaf voor haar club.
//   POST multipart { id?, actie: 'bewaar' | 'weg', titel, intro, tekst, publiek, van, foto?, fotoWeg? }
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const r = redactieVan(user)
  if (!r) return Response.json({ error: 'Dit mag je niet.' }, { status: 403 })
  if (Number(req.headers.get('content-length') ?? 0) > MAX_FOTO + 200_000) return Response.json({ error: 'Deze foto is te groot (max. 15 MB).' }, { status: 413 })
  const form = await req.formData().catch(() => null)
  if (!form) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  const foto = form.get('foto')
  try {
    const u = await nieuwsDoen(payload, r, Object.fromEntries([...form].filter(([, v]) => typeof v === 'string')), foto instanceof File && foto.size ? foto : null)
    if (!u) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return u.ok ? Response.json({ ok: true }) : Response.json({ error: u.error }, { status: u.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
