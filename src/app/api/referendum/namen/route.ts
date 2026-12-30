import type { Payload } from 'payload'

import { isFederationLevel } from '@/lib/access'
import { authUser } from '@/lib/api-auth'
import { clubMet } from '@/lib/club-rechten'
import { leesJson } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import type { Competitie } from '@/lib/referendum'
import { clubsVoor, COMPETITIES, deelnemers, geefDoor, lopendeRonde, namenKeuze, type ReeksClub, type Ronde } from '@/lib/referendum-server'

// Een club geeft haar namen door voor het referendum (lib/referendum.ts). De federatie kan het voor een club doen.
//   GET  ?club=  → { ronde, club, lijsten: [{ competitie, keuze, gekozen }] }
//   POST { club?, competitie, spelers: [{ id, email }] } → { ok }
type Toegang = { fout: Response } | { fout?: undefined; payload: Payload; ronde: Ronde; club: ReeksClub }
async function toegang(req: Request, club: unknown): Promise<Toegang> {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return { fout: Response.json({ error: 'Niet ingelogd.' }, { status: 401 }) }
  const eigen = clubMet(user, 'leden')
  const gevraagd = club == null || club === '' ? eigen : Number(club)
  if (gevraagd == null || !Number.isInteger(gevraagd) || (gevraagd !== eigen && !isFederationLevel(user))) return { fout: Response.json({ error: 'Dit mag je niet.' }, { status: 403 }) }
  const ronde = await lopendeRonde(payload)
  if (ronde?.status !== 'doorgeven') return { fout: Response.json({ error: 'Er worden nu geen namen gevraagd.' }, { status: 409 }) }
  const rij = (await clubsVoor(payload, ronde)).find((c) => c.id === gevraagd)
  if (!rij) return { fout: Response.json({ error: 'Deze club heeft geen ploeg in de reeks.' }, { status: 409 }) }
  return { payload, ronde, club: rij }
}

export async function GET(req: Request) {
  const t = await toegang(req, new URL(req.url).searchParams.get('club'))
  if (t.fout) return t.fout
  const { payload, ronde, club } = t
  const al = await deelnemers(payload, ronde.id, [{ club: { equals: club.id } }])
  const lijsten = await Promise.all(
    club.competities.map(async (competitie) => ({
      competitie,
      keuze: await namenKeuze(payload, ronde, club.id, competitie),
      gekozen: al.filter((d) => d.competitie === competitie).map((d) => ({ id: d.id, email: d.email })),
    })),
  )
  return Response.json({ ronde: { seizoen: ronde.seizoen, aantal: ronde.aantalNamen, tot: ronde.doorgevenTot }, club: { id: club.id, naam: club.naam }, lijsten })
}

export async function POST(req: Request) {
  const body = await leesJson(req)
  if (!body) return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  const t = await toegang(req, body.club)
  if (t.fout) return t.fout
  const competitie = body.competitie as Competitie
  if (!COMPETITIES.includes(competitie) || !t.club.competities.includes(competitie)) return Response.json({ error: 'Deze club heeft hier geen ploeg.' }, { status: 400 })
  const spelers = (Array.isArray(body.spelers) ? body.spelers : []).slice(0, 50).map((s) => ({ id: Number((s as { id?: unknown })?.id), email: String((s as { email?: unknown })?.email ?? '').trim().slice(0, 200) }))
  const r = await geefDoor(t.payload, t.ronde, t.club.id, competitie, spelers)
  return r ? Response.json({ error: r.fout }, { status: r.status }) : Response.json({ ok: true })
}
