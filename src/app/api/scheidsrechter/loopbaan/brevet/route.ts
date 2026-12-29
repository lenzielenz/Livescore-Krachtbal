import { userOfficialId } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { formatDateBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { mijnLoopbaan } from '@/lib/sr-loopbaan-server'
import { magScheidsrechtersVerdelen } from '@/lib/sr-toegang'
import { generateBrevetPdf } from '@/lib/submit/pdf-documenten'

/** Het brevet als PDF: ?id=12, voor het comité en voor de scheidsrechter zelf. */
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const id = Number(new URL(req.url).searchParams.get('id'))
  if (!(id > 0) || (Number(userOfficialId(user)) !== id && !(await magScheidsrechtersVerdelen(payload, user)))) return Response.json({ error: 'Niet gevonden.' }, { status: 404 })
  const d = (await mijnLoopbaan(payload, id)).dossier
  if (!d?.loopbaan?.brevetOp) return Response.json({ error: 'Er is nog geen brevet.' }, { status: 404 })
  const pdf = await generateBrevetPdf({ naam: d.naam, nr: d.loopbaan.brevetNr, op: formatDateBE(d.loopbaan.brevetOp) })
  return new Response(Buffer.from(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="brevet-${id}.pdf"` } })
}
