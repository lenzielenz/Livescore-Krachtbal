import { hasRole } from '@/lib/access'
import { authUser, userClubId } from '@/lib/api-auth'
import { magInClub } from '@/lib/club-rechten'
import { relId } from '@/lib/federatie-api'
import { leesIndeling } from '@/lib/indeling'
import { documentMeegeven } from '@/lib/medisch-document'
import { lidgeldMaken } from '@/lib/lidgeld-server'
import { basisUrl } from '@/lib/oauth'
import { getPayloadClient } from '@/lib/payload-client'
import { clubPloegen, ledenIndienen, lidOpslaan, ouderOpslaan, zorgVoorLogin } from '@/lib/registratie-server'

// Ledenregistratie door de club (zie lib/registratie-server.ts):
//   POST { actie: 'opslaan', playerId?, teamId, voornaam, achternaam, birthDate, geslacht, email?, ouderEmail?, ouder2Email?, soortLid,
//          wordtSpeler?, shirtNumber?, medischeKeuringOp? } → { ok, id, document } (document: enkel als het lid net speler werd)
//   POST { actie: 'login', playerId } → { ok, gemaild, link? } (enkel de clubbeheerder; de link enkel als er geen mail vertrok)
//   POST { actie: 'ouder', naam, email, kinderen: number[] } → { ok, id } (kinderen = de volledige lijst)
//   POST { actie: 'indienen', playerIds: number[] } → { ok, ingediend, overgeslagen }
// Enkel clubstaf (club-beheerder/-medewerker), enkel voor de eigen club.
export async function POST(req: Request) {
  const payload = await getPayloadClient()
  const user = await authUser(payload, req)
  if (!user) return Response.json({ error: 'Niet ingelogd.' }, { status: 401 })
  if (!magInClub(user, 'leden')) {
    return Response.json({ error: 'Enkel de staf van een club beheert de leden.' }, { status: 403 })
  }
  const clubId = userClubId(user)
  if (clubId == null) return Response.json({ error: 'Je account is niet aan een club gekoppeld.' }, { status: 400 })

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Ongeldige aanvraag.' }, { status: 400 })
  }

  try {
    if (body.actie === 'indienen') {
      const ids = (Array.isArray(body.playerIds) ? body.playerIds : []).map(Number).filter(Number.isFinite)
      if (!ids.length) return Response.json({ error: 'Kies minstens één lid.' }, { status: 400 })
      const r = await ledenIndienen(payload, clubId, ids.slice(0, 200))
      return Response.json({ ok: true, ...r })
    }
    if (body.actie === 'ouder') {
      const kinderen = (Array.isArray(body.kinderen) ? body.kinderen : []).map(Number).filter((n) => Number.isInteger(n) && n > 0)
      const r = await ouderOpslaan(payload, clubId, { naam: String(body.naam ?? '').slice(0, 120), email: String(body.email ?? ''), kinderen: kinderen.slice(0, 20) })
      if (!r.ok) return Response.json({ error: r.error }, { status: r.status })
      return Response.json({ ok: true, id: r.id })
    }
    if (body.actie === 'login') {
      if (!hasRole(user, 'club-beheerder')) return Response.json({ error: 'Enkel de clubbeheerder geeft een login.' }, { status: 403 })
      const id = Number(body.playerId)
      const p = Number.isInteger(id) ? await payload.findByID({ collection: 'players', id, depth: 0, disableErrors: true, overrideAccess: true }) : null
      if (!p || !(await clubPloegen(payload, clubId)).has(Number(relId(p.team)))) return Response.json({ error: 'Lid niet gevonden in jouw club.' }, { status: 404 })
      const r = await zorgVoorLogin(payload, id)
      if (r.status === 'geen-email') return Response.json({ error: 'Vul eerst zijn e-mailadres in.' }, { status: 400 })
      if (r.status === 'conflict') return Response.json({ error: 'Dat e-mailadres hoort al bij een ander lid of een andere club.' }, { status: 409 })
      return Response.json({ ok: true, gemaild: r.gemaild === true, ...(r.link && !r.gemaild ? { link: r.link } : {}) })
    }
    if (body.actie === 'opslaan') {
      const r = await lidOpslaan(payload, clubId, {
        playerId: body.playerId != null && body.playerId !== '' ? Number(body.playerId) : null,
        teamId: Number(body.teamId) || null,
        ...(body.indeling != null ? { indeling: leesIndeling(body.indeling) } : {}),
        voornaam: String(body.voornaam ?? ''),
        achternaam: String(body.achternaam ?? ''),
        birthDate: String(body.birthDate ?? ''),
        geslacht: String(body.geslacht ?? ''),
        email: body.email ? String(body.email) : null,
        ouderEmail: body.ouderEmail ? String(body.ouderEmail) : null,
        ouder2Email: body.ouder2Email ? String(body.ouder2Email) : null,
        soortLid: String(body.soortLid ?? 'speler'),
        wordtSpeler: body.wordtSpeler === true,
        shirtNumber: body.shirtNumber != null && body.shirtNumber !== '' ? Number(body.shirtNumber) : null,
        medischeKeuringOp: body.medischeKeuringOp ? String(body.medischeKeuringOp) : null,
      })
      if (!r.ok) return Response.json({ error: r.error }, { status: r.status })
      const nieuw = r.speler || ((body.playerId == null || body.playerId === '') && body.soortLid !== 'lid')
      if (r.speler) await lidgeldMaken(payload, Number(clubId), [r.id])
      return Response.json({ ok: true, id: r.id, document: nieuw ? await documentMeegeven(payload, r.id, basisUrl(req)) : null })
    }
    return Response.json({ error: 'Onbekende actie.' }, { status: 400 })
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 })
  }
}
