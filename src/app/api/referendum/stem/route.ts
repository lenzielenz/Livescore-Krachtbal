import { authUser } from '@/lib/api-auth'
import { dateStrBE } from '@/lib/datetime'
import { leesJson } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { isBelofte, kiesbaarVoor, PRIJZEN, PUNTEN, stemmenLoopt, type StemRegel } from '@/lib/referendum'
import { dagVoluit, dienStemIn, geopend, kandidaten, lopendeRonde, stemmerVoor } from '@/lib/referendum-server'
import { clientIp, rateLimit } from '@/lib/sse-hub'

// Stemmen voor speler/speelster van het jaar (zie lib/referendum.ts), met de persoonlijke link of met een login.
//   POST { actie: 'open', token? }            → wat deze speler ziet; tekent aan dat hij het bericht opende
//   POST { actie: 'indienen', token?, regels } → { op } — één keer, daarna ligt de stem vast
// De token reist in de aanvraag zelf, nooit in een adres dat in een logboek belandt.
export type StemStaat =
  | { stand: 'geen' | 'straks' | 'inloggen' | 'niet' | 'voorbij'; seizoen?: string }
  | { stand: 'gestemd'; seizoen: string; prijs: string; naam: string; op: string }
  | { stand: 'stemmen'; seizoen: string; prijs: string; naam: string; tot: string; clubs: { id: number; naam: string; spelers: { id: number; naam: string; belofte: boolean }[] }[] }

export async function POST(req: Request) {
  if (!rateLimit(`referendum:${clientIp(req)}`, 60, 60_000)) return Response.json({ error: 'Even geduld.' }, { status: 429 })
  const payload = await getPayloadClient()
  const body = await leesJson(req)
  if (!body) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  const token = typeof body.token === 'string' && /^[\w-]{20,60}$/.test(body.token) ? body.token : null
  const user = token ? null : await authUser(payload, req)
  const ronde = await lopendeRonde(payload)
  const staat = (s: StemStaat) => Response.json(s)

  if (body.actie === 'open') {
    if (!ronde) return staat({ stand: token ? 'voorbij' : 'geen' })
    if (ronde.status === 'doorgeven') return staat({ stand: 'straks', seizoen: ronde.seizoen })
    const d = token || user ? await stemmerVoor(payload, ronde, { token, user }) : null
    if (!d) return staat({ stand: token || user ? 'niet' : 'inloggen', seizoen: ronde.seizoen })
    const kop = { seizoen: ronde.seizoen, prijs: PRIJZEN[d.competitie].jaar, naam: d.naam }
    if (d.gestemdOp) return staat({ stand: 'gestemd', ...kop, op: d.gestemdOp })
    if (!stemmenLoopt(ronde, dateStrBE())) return staat({ stand: 'voorbij', seizoen: ronde.seizoen })
    await geopend(payload, d)
    const clubs = new Map<number, { id: number; naam: string; spelers: { id: number; naam: string; belofte: boolean }[] }>()
    for (const k of kiesbaarVoor(d, await kandidaten(payload, ronde, d.competitie))) {
      const club = clubs.get(k.clubId ?? 0) ?? { id: k.clubId ?? 0, naam: k.clubNaam, spelers: [] }
      club.spelers.push({ id: k.id, naam: k.naam, belofte: isBelofte(k, ronde.peildatum, ronde.maxLeeftijdBelofte) })
      clubs.set(club.id, club)
    }
    return staat({ stand: 'stemmen', ...kop, tot: ronde.stemmenTot ? dagVoluit(ronde.stemmenTot) : '', clubs: [...clubs.values()].sort((a, b) => a.naam.localeCompare(b.naam)) })
  }

  if (body.actie === 'indienen') {
    if (!ronde || !stemmenLoopt(ronde, dateStrBE())) return Response.json({ error: 'Stemmen is voorbij.' }, { status: 409 })
    if (!token && !user) return Response.json({ error: 'Log in om te stemmen.' }, { status: 401 })
    const d = await stemmerVoor(payload, ronde, { token, user })
    if (!d) return Response.json({ error: 'Je staat niet op de lijst.' }, { status: 403 })
    const regels: StemRegel[] = (Array.isArray(body.regels) ? body.regels : [])
      .slice(0, PUNTEN.length + 1)
      .map((r) => ({ speler: Number((r as { speler?: unknown })?.speler), punten: Number((r as { punten?: unknown })?.punten) }))
    const r = await dienStemIn(payload, ronde, d, regels)
    return 'fout' in r ? Response.json({ error: r.fout }, { status: r.status }) : Response.json({ ok: true, op: r.op })
  }
  return Response.json({ error: 'Onbekende actie.' }, { status: 400 })
}
