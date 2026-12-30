import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { blancoAttest, generateMedischeKaartPdf } from '@/lib/submit/pdf-medische-kaart'
import { huidigSeizoen } from '@/lib/uitlening'

// Het blanco medisch attest (PDF), voor iedereen: zonder login, zonder persoonsgegevens.
//   GET           → het algemene blad; de QR wijst naar /attest
//   GET ?club=12  → het blad van die club, met haar naam en een QR die haar aanwijst: ingescand komt het bij haar
//                   verantwoordelijke, die het bij het juiste lid voegt (lib/attest-club.ts)
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const seizoen = await huidigSeizoen(payload)
  const clubId = Number(new URL(req.url).searchParams.get('club')) || null
  const club = clubId ? await payload.findByID({ collection: 'clubs', id: clubId, depth: 0, disableErrors: true, overrideAccess: true }).catch(() => null) : null
  const pdf = await generateMedischeKaartPdf([blancoAttest(basisUrl(req), seizoen.label, club && { id: Number(club.id), naam: String(club.name ?? '') })])
  return new Response(Buffer.from(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="medisch-attest-blanco-${seizoen.label}.pdf"`,
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
