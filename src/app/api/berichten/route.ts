import { authUser } from '@/lib/api-auth'
import { enkelLezen, gelezen, herinnerLezers, instellen, meldBericht, openGesprek, overzicht, reageer, start, startMetLid, startTussen, stuur, verlaat, wieLas, wis } from '@/lib/berichten'
import { MAX_FOTO_BYTES } from '@/lib/bericht-foto'
import { leesJson, relId } from '@/lib/federatie-api'
import { zoalsBekeken } from '@/lib/kijkmodus'
import { getPayloadClient } from '@/lib/payload-client'
import { leesbareFout } from '@/lib/route-uitkomst'

// Berichten (wie wat mag: lib/berichten.ts).
//   GET                         mijn gesprekken
//   GET  ?g=ploeg:12[&voor=99]  één gesprek, met de laatste berichten of die van vóór bericht 99
//   GET  ?g=…&las=99            wie las bericht 99 (voor de schrijver en wie het gesprek leidt)
//   POST multipart { g, tekst, foto }
//   POST { g, actie: 'emoji' | 'stem', bericht, waarde } · 'las' | 'herinner' { bericht } · 'slot' { aan }
//   POST { g, actie: 'stuur', tekst, belangrijk?, poll? } · 'gelezen' { tot } · 'demp' | 'blok' { aan } · 'verlaat' · 'wis' | 'meld' { bericht }
//        { actie: 'start', wie: number[], naam? } · { actie: 'lid', lid } · { actie: 'ploeg', ploeg }   → { sleutel }
export async function GET(req: Request) {
  const payload = await getPayloadClient()
  const user = zoalsBekeken(await authUser(payload, req), req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  const q = new URL(req.url).searchParams
  const g = q.get('g')
  if (!g) return Response.json({ gesprekken: await overzicht(payload, user) })
  if (q.has('las')) {
    const las = await wieLas(payload, user, g, relId(q.get('las')) ?? -1)
    return las ? Response.json(las) : Response.json({ error: 'Dit kan je niet zien.' }, { status: 404 })
  }
  const gesprek = await openGesprek(payload, user, g, relId(q.get('voor')))
  return gesprek ? Response.json({ gesprek }) : Response.json({ error: 'Dit gesprek bestaat niet meer.' }, { status: 404 })
}

export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (req.headers.get('content-type')?.startsWith('multipart/form-data')) {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_FOTO_BYTES + 10_000) return Response.json({ error: 'Die foto is te groot.' }, { status: 413 })
    try {
      const form = await req.formData()
      const foto = form.get('foto')
      if (!(foto instanceof File) || !foto.size || foto.size > MAX_FOTO_BYTES) return Response.json({ error: 'Kies een foto tot 12 MB.' }, { status: 400 })
      const r = await stuur(payload, user, String(form.get('g') ?? ''), String(form.get('tekst') ?? ''), { foto: await foto.arrayBuffer() })
      return r.ok ? Response.json(r) : Response.json({ error: r.error }, { status: r.status })
    } catch (err) {
      return Response.json({ error: leesbareFout(err) }, { status: 400 })
    }
  }
  const b = (await leesJson(req)) ?? {}
  const g = typeof b.g === 'string' ? b.g : ''
  const id = relId(b.bericht)
  const doe = () => {
    switch (b.actie) {
      case 'stuur':
        return stuur(payload, user, g, typeof b.tekst === 'string' ? b.tekst : '', { belangrijk: b.belangrijk === true, ...(b.poll !== undefined ? { poll: b.poll } : {}) })
      case 'emoji':
      case 'stem':
        return id != null ? reageer(payload, user, g, id, b.actie, b.waarde) : null
      case 'las':
        return id != null ? reageer(payload, user, g, id, 'gelezen', null) : null
      case 'herinner':
        return id != null ? herinnerLezers(payload, user, g, id) : null
      case 'slot':
        return enkelLezen(payload, user, g, b.aan === true)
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
      case 'lid': {
        const lid = relId(b.lid)
        return lid != null ? startMetLid(payload, user, lid) : null
      }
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
