import { authUser } from '@/lib/api-auth'
import { gelezen, instellen, meldBericht, openGesprek, overzicht, start, startTussen, stuur, verlaat, wis } from '@/lib/berichten'
import { leesJson, relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Berichten (wie wat mag: lib/berichten.ts).
//   GET                         mijn gesprekken
//   GET  ?g=ploeg:12[&voor=99]  één gesprek, met de laatste berichten of die van vóór bericht 99
//   POST { g, actie: 'stuur', tekst } · 'gelezen' { tot } · 'demp' | 'blok' { aan } · 'verlaat' · 'wis' | 'meld' { bericht }
//        { actie: 'start', wie: number[], naam? } · { actie: 'ploeg', ploeg }   → { sleutel }
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const q = new URL(req.url).searchParams
  const g = q.get('g')
  if (!g) return Response.json({ gesprekken: await overzicht(payload, user) })
  const gesprek = await openGesprek(payload, user, g, relId(q.get('voor')))
  return gesprek ? Response.json({ gesprek }) : Response.json({ error: 'Dit gesprek bestaat niet meer.' }, { status: 404 })
}

export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const b = (await leesJson(req)) ?? {}
  const g = typeof b.g === 'string' ? b.g : ''
  const id = relId(b.bericht)
  const doe = () => {
    switch (b.actie) {
      case 'stuur':
        return stuur(payload, user, g, typeof b.tekst === 'string' ? b.tekst : '')
      case 'gelezen':
        return gelezen(payload, user, g, Number(b.tot) || 0)
      case 'demp':
        return instellen(payload, user, g, 'gedempt', b.aan === true)
      case 'blok':
        return instellen(payload, user, g, 'blok', b.aan === true)
      case 'verlaat':
        return verlaat(payload, user, g)
      case 'wis':
        return id != null ? wis(payload, user, g, id) : null
      case 'meld':
        return id != null ? meldBericht(payload, user, g, id) : null
      case 'start':
        return start(payload, user, (Array.isArray(b.wie) ? b.wie : []).map(relId).filter((x): x is number => x != null), typeof b.naam === 'string' ? b.naam : '')
      case 'ploeg': {
        const ploeg = relId(b.ploeg)
        return ploeg != null ? startTussen(payload, user, ploeg) : null
      }
    }
    return null
  }
  try {
    const r = await doe()
    if (!r) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
    return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
  } catch (err) {
    return Response.json({ error: leesbareFout(err) }, { status: 400 })
  }
}
