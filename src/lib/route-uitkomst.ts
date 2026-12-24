import { authUser } from './api-auth'
import { leesJson } from './federatie-api'
import { getPayloadClient } from './payload-client'
import type { Uitkomst } from './wie-komt'

/** Een fout zoals een gebruiker ze mag zien: nooit een ruwe databankfout. */
export function leesbareFout(err: unknown): string {
  const t = err instanceof Error ? err.message : ''
  if (t && t.length < 200 && !/failed query|constraint|SQLITE|relation "/i.test(t)) return t
  console.error('[route]', err)
  return 'Niet gelukt. Probeer opnieuw.'
}

type Ctx = { payload: Awaited<ReturnType<typeof getPayloadClient>>; user: NonNullable<Awaited<ReturnType<typeof authUser>>>; b: Record<string, unknown> }

/** Een POST-route voor wie ingelogd is. `null` = ongeldige aanvraag; de rechten kijkt `doe` zelf na. */
export function postRoute(doe: (c: Ctx) => Promise<Uitkomst | null>) {
  return async (req: Request): Promise<Response> => {
    const payload = await getPayloadClient()
    const user = await authUser(payload, req)
    if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
    try {
      const r = await doe({ payload, user, b: (await leesJson(req)) ?? {} })
      if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
      return r.ok ? Response.json({ ok: true }) : Response.json({ error: r.error }, { status: r.status })
    } catch (err) {
      return Response.json({ error: leesbareFout(err) }, { status: 400 })
    }
  }
}
