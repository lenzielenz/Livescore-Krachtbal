import { authUser } from '@/lib/api-auth'
import { avVersie, laadAv } from '@/lib/algemene-vergadering-server'
import { getPayloadClient } from '@/lib/payload-client'
import { acquireConnection, clientIp, releaseConnection, SSE_HEADERS, subscribe } from '@/lib/sse-hub'
import { HARTSLAG_MS } from '@/lib/sse-leven'

export const dynamic = 'force-dynamic'

// Live in de zaal: één gedeelde poller per vergadering kijkt of er iets veranderde (een stemming gaat open of dicht) en
// zegt enkel dat. Elk scherm haalt daarna zijn eigen beeld op, want dat is voor iedereen anders.
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  const id = Number(new URL(req.url).searchParams.get('id')) || 0
  if (!user || !(await laadAv(payload, user, id))) return new Response('Niet gevonden.', { status: 404 })
  const ip = clientIp(req)
  if (!acquireConnection(ip)) return new Response('Te veel gelijktijdige verbindingen.', { status: 429 })
  const encoder = new TextEncoder()
  let opgeruimd = false
  let uit: (() => void) | null = null
  let hartslag: ReturnType<typeof setInterval> | null = null
  let ruimOp: () => void = () => {}
  const stream = new ReadableStream({
    start(controller) {
      const stuur = (s: string) => {
        if (opgeruimd) return
        try {
          controller.enqueue(encoder.encode(s))
        } catch {
          ruimOp()
        }
      }
      ruimOp = () => {
        if (opgeruimd) return
        opgeruimd = true
        uit?.()
        if (hartslag) clearInterval(hartslag)
        try {
          controller.close()
        } catch {
          /* al dicht */
        }
        releaseConnection(ip)
      }
      uit = subscribe(`av:${id}`, () => avVersie(payload, id), (f) => stuur(`event: versie\ndata: ${JSON.stringify(f.data)}\n\n`), 1500)
      hartslag = setInterval(() => stuur('event: ping\ndata: {}\n\n'), HARTSLAG_MS)
      req.signal.addEventListener('abort', ruimOp)
    },
    cancel() {
      ruimOp()
    },
  })
  return new Response(stream, { headers: SSE_HEADERS })
}
