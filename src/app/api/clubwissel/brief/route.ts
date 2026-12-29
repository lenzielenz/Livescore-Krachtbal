import { authUser } from '@/lib/api-auth'
import { formatDateBE } from '@/lib/datetime'
import { relId } from '@/lib/meldingen'
import { getPayloadClient } from '@/lib/payload-client'
import { leeftijd } from '@/lib/registratie'
import { generateOpzegbriefPdf } from '@/lib/submit/pdf-documenten'

/** De opzegbrief als PDF: ingevuld voor jezelf of je kind (?speler=), anders een lege brief. */
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = (await authUser(payload, req)) as { player?: unknown; kinderen?: unknown[] } | null
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const id = Number(new URL(req.url).searchParams.get('speler'))
  const eigen = [relId(user.player), ...(user.kinderen ?? []).map(relId)]
  if (id && !eigen.includes(id)) return Response.json({ error: 'Enkel je eigen brief.' }, { status: 403 })
  const [p, s] = await Promise.all([id ? payload.findByID({ collection: 'players', id, depth: 1, disableErrors: true, overrideAccess: true }) : null, payload.findGlobal({ slug: 'secretariaat', depth: 0 }).catch(() => null)])
  const jaar = p?.birthDate ? leeftijd(p.birthDate) : null
  const pdf = await generateOpzegbriefPdf({
    speler: {
      naam: p ? String(p.name) : '',
      adres: p ? [p.straat, [p.postcode, p.gemeente].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '',
      geboortedatum: p?.birthDate ? formatDateBE(p.birthDate) : '',
      lidnummer: String(p?.vergunningsnummer ?? ''),
      minderjarig: jaar != null && jaar < 18,
    },
    club: p?.club && typeof p.club === 'object' ? String(p.club.name) : '',
    federatie: `KVKBF${s?.adres ? `, ${String(s.adres).split(/ - |\n/)[0]}` : ''}`,
  })
  return new Response(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="opzegbrief.pdf"' } })
}
