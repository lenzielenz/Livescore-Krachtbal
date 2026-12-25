import { authUser } from '@/lib/api-auth'
import { streamVan } from '@/lib/berichten'
import { getPayloadClient } from '@/lib/payload-client'
import { HARTSLAG_MS } from '@/lib/sse-leven'
import { SSE_HEADERS, acquireConnection, clientIp, releaseConnection, subscribe } from '@/lib/sse-hub'

export const dynamic = 'force-dynamic'

// Live meelezen met één gesprek. Stuurt enkel dát er iets veranderde; het scherm haalt de berichten zelf op,
// zodat de rechten telkens opnieuw gelden. Eén gedeelde poller per gesprek (lib/sse-hub.ts).
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return new Response('Niet ingelogd.', { status: 401 })
  const g = new URL(req.url).searchParams.get('g') ?? ''
  const poll = await streamVan(payload, user, g)
  if (!poll) return new Response('Dit gesprek bestaat niet meer.', { status: 404 })
  const ip = clientIp(req)
  if (!acquireConnection(ip)) return new Response('Te veel gelijktijdige verbindingen.', { status: 429 })

  const encoder = new TextEncoder()
  let klaar = false
  let af: (() => void) | null = null
  let hart: ReturnType<typeof setInterval> | null = null
  let sluit = () => {}
  const stream = new ReadableStream({
    start(controller) {
      const stuur = (event: string, data: unknown) => {
        if (klaar) return
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        } catch {
          sluit()
        }
      }
      sluit = () => {
        if (klaar) return
        klaar = true
        af?.()
        if (hart) clearInterval(hart)
        try {
          controller.close()
        } catch {
          /* al gesloten */
        }
        releaseConnection(ip)
      }
      af = subscribe(`chat:${g}`, poll, (frame) => stuur('update', frame.data), 2000)
      hart = setInterval(() => stuur('ping', {}), HARTSLAG_MS)
      req.signal.addEventListener('abort', () => sluit())
    },
    cancel() {
      sluit()
    },
  })
  return new Response(stream, { headers: SSE_HEADERS })
}
