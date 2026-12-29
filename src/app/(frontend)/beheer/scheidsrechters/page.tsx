import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE, formatTimeBE, shiftDateStr, zaterdagVan } from '@/lib/datetime'
import { relId } from '@/lib/federatie-api'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { LEEG_PROFIEL } from '@/lib/scheidsrechter-planning'
import { speelWeekends } from '@/lib/sr-beschikbaarheid'
import { isAkkoord } from '@/lib/sr-aanduiding'
import { laadBeschikbaarheid, laadProfielen } from '@/lib/sr-beschikbaarheid-server'
import { srStand } from '@/lib/sr-loopbaan-server'
import { magScheidsrechtersVerdelen } from '@/lib/sr-toegang'
import { aantalVelden, verdeelVelden } from '@/lib/velden'
import { FederatieAlleen } from '../FederatieAlleen'
import { ScheidsrechterKnop } from './ScheidsrechterKnop'
import { SrPlanner } from './SrPlanner'
import type { SrClub, SrPersoon, SrWedstrijd } from './typen'
import '../federatie-tools.css'
import './sr-planner.css'

export const dynamic = 'force-dynamic'

const WEKEN = 10

// Scheidsrechters verdelen, voor de verantwoordelijke in het comité (de federatie, of wie de functie
// "Scheidsrechters verdelen" kreeg). Drie tabbladen: de wedstrijden van een speelweekend verdelen, zien
// wie wanneer kan, en per scheidsrechter de afspraken bijhouden (vervoer, terreinen, clubs, reeksen).
export default async function ScheidsrechtersPage() {
  const me = await getAuthUser()
  const payload = await getPayloadClient()
  if (!(await magScheidsrechtersVerdelen(payload, me))) return <FederatieAlleen titel="Scheidsrechters verdelen" />

  const vandaag = dateStrBE()
  const nu = Date.now()
  const eerste = zaterdagVan(vandaag)
  // Tot en met de zondag van het laatste weekend, zodat er nooit een half weekend in beeld staat.
  const einde = shiftDateStr(eerste, WEKEN * 7 + 1)
  const [matches, officials, clubsRes, profielen, data] = await Promise.all([
    payload.find({
      collection: 'matches',
      where: {
        and: [
          { analyseOnly: { not_equals: true } },
          { isDemo: { not_equals: true } },
          { status: { equals: 'scheduled' } },
          { date: { greater_than_equal: new Date(nu - 6 * 3600_000).toISOString() } },
          { date: { less_than: `${shiftDateStr(einde, 1)}T00:00:00.000Z` } },
        ],
      },
      select: { date: true, homeTeam: true, awayTeam: true, reeks: true },
      sort: 'date',
      depth: 1,
      limit: 3000,
      pagination: false,
      overrideAccess: true,
    }),
    payload.find({ collection: 'officials', where: { type: { equals: 'scheidsrechter' } }, sort: 'name', depth: 1, limit: 500, pagination: false, overrideAccess: true }),
    payload.find({
      collection: 'clubs',
      where: { analyseOnly: { not_equals: true } },
      select: { name: true, plaats: true, lat: true, lng: true, velden: true },
      sort: 'name',
      depth: 0,
      limit: 1000,
      pagination: false,
      overrideAccess: true,
    }),
    laadProfielen(payload),
    laadBeschikbaarheid(payload, { van: shiftDateStr(vandaag, -1), tot: einde }),
  ])
  const ids = matches.docs.map((m) => Number(m.id))
  const sheets = ids.length
    ? await payload.find({
        collection: 'matchsheets',
        where: { and: [{ match: { in: ids } }, { assignedReferee: { exists: true } }] },
        select: { match: true, assignedReferee: true, srAkkoordDoor: true, srAkkoordDag: true },
        depth: 0,
        limit: ids.length,
        pagination: false,
        overrideAccess: true,
      })
    : { docs: [] }
  const bladVan = new Map(sheets.docs.map((s) => [relId(s.match), s]))

  const clubs: SrClub[] = clubsRes.docs.map((c) => ({ id: Number(c.id), naam: String(c.name ?? ''), plaats: String(c.plaats ?? ''), lat: c.lat ?? null, lng: c.lng ?? null, velden: aantalVelden(c.velden) }))
  const clubVan = new Map(clubs.map((c) => [c.id, c]))
  const team = (v: unknown) => (v && typeof v === 'object' ? (v as { name?: unknown; club?: unknown }) : null)
  const zonderVeld = matches.docs.map((m) => {
    const thuis = team(m.homeTeam)
    const uit = team(m.awayTeam)
    const at = new Date(String(m.date))
    const blad = bladVan.get(Number(m.id))
    const club = clubVan.get(relId(thuis?.club) ?? -1)
    return {
      matchId: Number(m.id),
      dag: dateStrBE(at),
      aftrap: at.getTime(),
      uur: formatTimeBE(at),
      thuis: String(thuis?.name ?? '?'),
      uit: String(uit?.name ?? '?'),
      reeks: String(m.reeks ?? ''),
      reeksNaam: reeksNaam(m.reeks),
      terrein: club?.plaats || club?.naam || '',
      clubs: [relId(thuis?.club), relId(uit?.club)],
      scheidsrechter: relId(blad?.assignedReferee),
      akkoord: blad ? isAkkoord(blad, m.date) : false,
    }
  })
  // Per terrein en dag: op welk veld valt elke wedstrijd?
  const perTerrein = new Map<string, typeof zonderVeld>()
  for (const w of zonderVeld) perTerrein.set(`${w.dag}|${w.clubs[0]}`, [...(perTerrein.get(`${w.dag}|${w.clubs[0]}`) ?? []), w])
  const veldVan = new Map([...perTerrein.values()].flatMap((l) => [...verdeelVelden(l, clubVan.get(l[0].clubs[0] ?? -1)?.velden ?? 1)]))
  const wedstrijden: SrWedstrijd[] = zonderVeld.map((w) => {
    const v = veldVan.get(w.matchId)!
    return { ...w, ...v, baan: `${w.dag}|${w.clubs[0]}|${v.veld}` }
  })
  const stand = await srStand(payload, officials.docs)
  const personen: SrPersoon[] = officials.docs.map((o) => {
    const user = o.user && typeof o.user === 'object' ? (o.user as { club?: unknown }) : null
    const s = stand.get(Number(o.id))
    const club = relId(user?.club) ?? s?.club ?? null
    return {
      id: Number(o.id),
      naam: String(o.name ?? ''),
      club,
      clubNaam: club != null ? (clubVan.get(club)?.naam ?? null) : null,
      heeftLogin: o.user != null,
      profiel: profielen.get(Number(o.id)) ?? LEEG_PROFIEL,
      beletsel: s?.beletsel ?? null,
      stage: s?.stage ?? false,
    }
  })
  const weekends = speelWeekends(wedstrijden, wedstrijden.length ? [] : [eerste])

  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <div className="sr-kop">
          <h1 className="page-title">Scheidsrechters</h1>
          <span className="sr-kop-knoppen">
            <Link className="fs-knop" href="/beheer/opleiding">
              <Ic>🎓</Ic> <span className="sr-knop-tekst">Opleiding</span>
            </Link>
            {isFederationLevel(me) && <ScheidsrechterKnop />}
          </span>
        </div>
        {personen.length === 0 ? (
          <p className="empty">
            Nog geen scheidsrechters in het systeem. Voeg de eerste toe met de knop hierboven, of via het{' '}
            <Link href="/admin/collections/officials" style={{ color: 'var(--accent)' }}>beheer</Link>.
          </p>
        ) : (
          <SrPlanner data={{ wedstrijden, personen, clubs, weekends, ...data }} />
        )}
      </div>
    </>
  )
}
