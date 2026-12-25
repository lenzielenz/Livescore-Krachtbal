import { icsVan } from '@/lib/agenda'
import { laadActiviteit } from '@/lib/agenda-server'
import { relId } from '@/lib/federatie-api'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'

// Eén activiteit voor in je eigen agenda. De agenda is publiek; er staan geen namen in.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await laadActiviteit(await getPayloadClient(), relId((await params).id) ?? -1)
  if (!a) return new Response('Niet gevonden.', { status: 404 })
  return new Response(icsVan({ id: Number(a.id), titel: a.titel, dag: a.dag, uur: a.uur || null, tot: a.tot || null, plaats: a.plaats ?? '', afgelast: Boolean(a.afgelast) }, `${basisUrl(req)}/agenda`, new Date()), {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="krachtbal-${a.dag}.ics"`, 'Cache-Control': 'no-cache' },
  })
}
