import { authUser } from '@/lib/api-auth'
import { wisselAanvragen, wisselBehandelen, wisselZoeken, type WisselActie } from '@/lib/clubwissel-server'
import { getPayloadClient } from '@/lib/payload-client'

const ACTIES = new Set(['vrijgeven', 'weigeren', 'goedkeuren', 'afwijzen', 'intrekken'])

// Van club veranderen (lib/clubwissel-server.ts). POST { actie, … }:
//   zoeken      { voornaam, achternaam, geboren }                     enkel op volledige naam en geboortedatum
//   aanvragen   { …, naarPloeg, soort, brief, akkoord }               de nieuwe club
//   vrijgeven | weigeren { id, toelichting }                          de vorige club
//   goedkeuren | afwijzen { id, toelichting }                         de federatie (ook via het bord)
//   intrekken   { id }                                                de nieuwe club, het lid of de federatie
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const actie = String(b.actie ?? '')
  try {
    const r =
      actie === 'zoeken'
        ? await wisselZoeken(payload, user, b)
        : actie === 'aanvragen'
          ? await wisselAanvragen(payload, user, b)
          : ACTIES.has(actie)
            ? await wisselBehandelen(payload, user, Number(b.id), actie as WisselActie, String(b.toelichting ?? ''))
            : { ok: false as const, status: 400, error: 'Onbekende actie.' }
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
