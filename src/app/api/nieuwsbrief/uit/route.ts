import { abonneeZet } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'

// Uitschrijven met de knop in het mailprogramma zelf (RFC 8058): een POST naar het adres uit de mailkop. Een GET
// verandert niets, want een virusscanner volgt elke link; die gaat naar de pagina met de knop.
export async function POST(req: Request) {
  await abonneeZet(await getPayloadClient(), new URL(req.url).searchParams.get('t'), 'uit')
  return new Response(null, { status: 204 })
}
export function GET(req: Request) {
  return new Response(null, { status: 303, headers: { Location: `/nieuwsbrief/uit?t=${encodeURIComponent(new URL(req.url).searchParams.get('t') ?? '')}` } })
}
