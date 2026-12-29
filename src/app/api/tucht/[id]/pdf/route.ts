import { authUser } from '@/lib/api-auth'
import { formatDateBE, formatDateTimeBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { generateTuchtPdf } from '@/lib/submit/pdf-documenten'
import { besluitTekst, INSTANTIE_LABEL } from '@/lib/tucht'
import { zaakBeeld } from '@/lib/tucht-server'

/** De uitnodiging of de beslissing van één ronde als PDF: ?ronde=0&soort=beslissing. Enkel voor wie de zaak mag zien. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const z = await zaakBeeld(payload, user, Number((await params).id))
  const q = new URL(req.url).searchParams
  const r = z?.rondes[Number(q.get('ronde') ?? 0)]
  const soort = q.get('soort') === 'uitnodiging' ? 'uitnodiging' : 'beslissing'
  const zit = r?.zittingen.at(-1)
  if (!z || !r || (soort === 'uitnodiging' ? !zit : !r.besluit)) return Response.json({ error: 'Niet gevonden.' }, { status: 404 })
  const laatste = r === z.rondes.at(-1)
  const pdf = await generateTuchtPdf({
    nummer: z.id,
    soort,
    instantie: INSTANTIE_LABEL[r.instantie],
    betrokkene: z.naam,
    club: z.club,
    feiten: z.feiten,
    zitting: zit ? { op: formatDateTimeBE(zit.op), plaats: zit.plaats } : undefined,
    minderjarig: z.minderjarig,
    beslissing: r.besluit ? { tekst: besluitTekst(r.besluit), motivering: r.besluit.motivering, op: formatDateBE(r.besluit.op), door: r.besluit.door } : undefined,
    beroepTot: laatste && z.beroepTot ? formatDateBE(z.beroepTot) : null,
  })
  return new Response(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="tucht-${z.id}-${soort}.pdf"` } })
}
