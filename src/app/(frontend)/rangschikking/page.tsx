import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { userClubId, userTeamId, userTeamIds } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { clinchStatus } from '@/lib/championship'
import { clubColors, clubLogoFit, clubLogoUrl } from '@/lib/match-engine'
import { formatDateTimeBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksenMetData } from '@/lib/analyse-season'
import { ploegvorm } from '@/lib/ploegvorm'
import { isAdultReeks, type Reeks } from '@/lib/reeksen'
import { buildSuperstars } from '@/lib/superstars'
import { buildReeksStandings, seizoenenVanReeks } from '@/lib/reeks-standings'
import { besluitVan } from '@/lib/seizoen-server'
import { computeStandings } from '@/lib/standings'
import { ReeksKiezer } from './ReeksKiezer'
import { naamInReeks } from '@/lib/ploeg-reeksen'
import { Stand, type StandRij } from './Stand'
import './stand.css'

export const dynamic = 'force-dynamic'

type TeamInfo = { name: string; logoUrl: string | null; logoFit: ReturnType<typeof clubLogoFit>; colors: ReturnType<typeof clubColors>; clubId: number | null }

const rel = (v: unknown): number | null =>
  v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null

const clubIdOf = (team: unknown): number | null => rel((team as { club?: unknown })?.club)

export default async function RangschikkingPage({ searchParams }: { searchParams: Promise<{ reeks?: string; seizoen?: string }> }) {
  const { reeks: reeksParam, seizoen: seizoenParam } = await searchParams
  const payload = await getPayloadClient()

  // Enkel reeksen waarin effectief een ploeg speelt. De federatie-indeling telt 27 reeksen; wie
  // door een keuzelijst vol lege reeksen moet, vindt zijn eigen reeks niet. Zonder ploegen valt
  // de lijst terug op de volledige indeling, zodat de keuze nooit leeg staat.
  const reeksen = await reeksenMetData(payload, competitionWhere())
  const bekend = (x: unknown): x is string => typeof x === 'string' && reeksen.some((o) => o.value === x)

  // Ingelogd? Onthoud de eigen club + ploeg (voor de standaardreeks + de highlight).
  const me = await getAuthUser()
  const myClub = userClubId(me)
  const myClubNum = myClub == null ? null : Number(myClub)
  const myTeamId = userTeamId(me)
  const myTeamIdsCoach = userTeamIds(me)

  // Standaardreeks: gevraagde reeks → anders de reeks van je eigen ploeg ("Mijn ploeg"/"Mijn
  // profiel") → anders (coach) een van je gekozen ploegen → anders eender welke ploeg van je
  // club → anders de reeks van de recentste afgelopen wedstrijd → anders de hoogste reeks.
  let reeks: string | null = bekend(reeksParam) ? reeksParam : null
  if (!reeks && myTeamId != null) {
    const myTeamDoc = await payload.findByID({ collection: 'teams', id: Number(myTeamId), depth: 0 }).catch(() => null)
    if (myTeamDoc && bekend(myTeamDoc.reeks)) reeks = myTeamDoc.reeks as string
  }
  if (!reeks && myTeamIdsCoach.length > 0) {
    const coachTeams = await payload
      .find({ collection: 'teams', where: { id: { in: myTeamIdsCoach } }, depth: 0, limit: myTeamIdsCoach.length })
      .catch(() => ({ docs: [] as { reeks?: unknown }[] }))
    const r = coachTeams.docs.map((t) => t.reeks).find(bekend)
    if (typeof r === 'string') reeks = r
  }
  if (!reeks && myClubNum != null) {
    const myTeam = await payload
      .find({ collection: 'teams', where: { and: [{ club: { equals: myClubNum } }, competitionWhere()] }, depth: 0, limit: 50 })
      .catch(() => ({ docs: [] as { reeks?: unknown }[] }))
    const r = myTeam.docs.map((t) => t.reeks).find(bekend)
    if (typeof r === 'string') reeks = r
  }
  if (!reeks) {
    const latest = await payload
      .find({ collection: 'matches', where: { and: [{ status: { equals: 'finished' } }, competitionWhere()] }, sort: '-date', depth: 0, limit: 1 })
      .catch(() => ({ docs: [] as { reeks?: unknown }[] }))
    const r = latest.docs[0]?.reeks
    reeks = bekend(r) ? r : reeksen[0].value
  }

  // De stand van één seizoen: standaard het lopende, in de zomer nog de eindstand van het vorige.
  const [stand, seizoenen] = await Promise.all([buildReeksStandings(payload, reeks, /^\d{4}-\d{4}$/.test(seizoenParam ?? '') ? seizoenParam : null), seizoenenVanReeks(payload, reeks)])
  const { seizoen, standings: table, remaining } = stand
  const { fixtures, results: standingsMatches } = stand.clinchCtx
  if (!seizoenen.includes(seizoen)) seizoenen.unshift(seizoen)
  const vorigSeizoen = seizoen !== seizoenen[0]
  const [teamsRes, besluit] = await Promise.all([
    table.length
      ? payload.find({ collection: 'teams', where: { id: { in: table.map((r) => r.teamId) } }, depth: 2, limit: table.length, pagination: false }).catch(() => ({ docs: [] as { id: number; name: string }[] }))
      : { docs: [] as { id: number; name: string }[] },
    besluitVan(payload, seizoen),
  ])
  const teamInfo = new Map<number, TeamInfo>()
  for (const t of teamsRes.docs) {
    teamInfo.set(Number(t.id), { name: naamInReeks(t, reeks, seizoen), logoUrl: clubLogoUrl(t), logoFit: clubLogoFit(t), colors: clubColors(t), clubId: clubIdOf(t) })
  }
  const teamIds = table.map((r) => r.teamId)

  const leaderId = table[0]?.teamId ?? null
  const titelCtx = { fixtures, results: standingsMatches }
  // Enkel om de leider in goud te zetten zodra die wiskundig kampioen is.
  const titel = leaderId != null ? clinchStatus(table, remaining, leaderId, titelCtx) : null

  // Degradatie-/gevarenzone: enkel bij volwassen reeksen (jeugd kan niet stijgen/dalen). Bij
  // krachtbal zakt enkel de allerlaatste van de reeks — de zone is dus altijd één ploeg groot.
  const RELEGATION = 1
  const adult = isAdultReeks(reeks as Reeks)
  const kampioen = besluit?.kampioen[reeks] ?? (titel?.clinched ? leaderId : null)
  const dangerFrom = adult && table.length >= 6 ? table.length - RELEGATION : -1

  // Positie t.o.v. een week geleden: rangschikking uit de wedstrijden van vóór 7 dagen.
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
  const prevMatches = standingsMatches.filter((m) => m.date && new Date(m.date).getTime() < weekAgo)
  const prevTable = computeStandings(prevMatches, teamIds)
  const prevRank = new Map(prevTable.map((r, i) => [r.teamId, i]))

  // Alles gespeeld en samen bovenaan: een testwedstrijd beslist (RVIO art. 29).
  const samen = titel?.testwedstrijd.length && leaderId != null && !besluit ? [leaderId, ...titel.testwedstrijd] : []
  const test = samen.length
    ? (await payload.find({ collection: 'matches', where: { and: [{ testVoor: { equals: reeks } }, { seizoen: { equals: seizoen } }] }, sort: '-date', depth: 0, limit: 1 }).catch(() => ({ docs: [] }))).docs[0]
    : null

  const eigenPloegen = new Set([myTeamId, ...myTeamIdsCoach].filter((x) => x != null).map(Number))
  const rijen: StandRij[] = table.map((r, i) => {
    const info = teamInfo.get(r.teamId)
    const toen = prevRank.get(r.teamId)
    return {
      teamId: r.teamId,
      plaats: i + 1,
      naam: info?.name ?? '—',
      logoUrl: info?.logoUrl ?? null,
      logoFit: info?.logoFit ?? null,
      ringColor: info?.colors?.primary ?? null,
      eigen: eigenPloegen.has(r.teamId) ? 'ploeg' : myClubNum != null && info?.clubId === myClubNum ? 'club' : null,
      gespeeld: r.played,
      gewonnen: r.won,
      gelijk: r.drawn,
      verloren: r.lost,
      forfaits: r.forfaits,
      voor: r.goalsFor,
      tegen: r.goalsAgainst,
      punten: r.points,
      vorm: ploegvorm(standingsMatches, r.teamId),
      // Enkel in het lopende seizoen van een volwassen reeks: jeugd stijgt of daalt niet.
      loop: adult && !vorigSeizoen && !besluit && prevMatches.length > 0 && toen != null ? toen - i : 0,
      gevaar: besluit ? besluit.daalt.has(r.teamId) : dangerFrom >= 0 && i >= dangerFrom,
      kampioen: r.teamId === kampioen,
      gevolg: besluit?.stijgt.has(r.teamId) ? 'stijgt' : besluit?.daalt.has(r.teamId) ? 'daalt' : null,
      straf: r.strafpunten ?? 0,
    }
  })

  // De reeksen van je eigen club bovenaan in de kiezer.
  const clubReeksen =
    myClubNum != null
      ? await payload
          .find({ collection: 'teams', where: { and: [{ club: { equals: myClubNum } }, competitionWhere()] }, depth: 0, limit: 100, select: { reeks: true } })
          .then((x) => new Set(x.docs.map((t) => t.reeks as string)))
          .catch(() => new Set<string>())
      : new Set<string>()

  // Topscorers van dezelfde reeks: je kijkt hier tóch al naar deze reeks, dus dat hoort hier —
  // geen extra pagina of klik voor. Telt zowel worp-events als snelscore-doelpunten mee.
  const topscorers = (await buildSuperstars(payload, reeks, seizoen).catch(() => [])).slice(0, 5)

  return (
    <>
      <SiteHeader active="stand" />
      <div className="site stnd-pagina">
        <h1 className="stnd-titel">Rangschikking {reeksen.find((o) => o.value === reeks)?.label}</h1>
        <ReeksKiezer reeks={reeks} opties={reeksen} eigen={reeksen.filter((o) => clubReeksen.has(o.value))} seizoen={seizoen} seizoenen={seizoenen} />

        {rijen.length === 0 ? <p className="empty">Nog geen ploegen of wedstrijden in deze reeks.</p> : <Stand rijen={rijen} />}

        {samen.length > 0 && (
          <Link href={test ? `/match/${test.id}` : '/live'} className="stnd-test">
            <b><Ic>⚖️</Ic> Testwedstrijd om de titel</b>
            {samen.map((t) => teamInfo.get(t)?.name).join(' – ')}
            {test && <small>{formatDateTimeBE(String(test.date))}{test.plaats ? ` · ${test.plaats}` : ''}</small>}
          </Link>
        )}

        {topscorers.length > 0 && (
          <section>
            <h2 className="stnd-kop">Topscorers</h2>
            <ol className="stnd-top">
              {topscorers.map((p, i) => (
                <li key={p.playerId}>
                  <Link href={`/spelers/${p.playerId}`} className="sh-tegel">
                    <span className={`stnd-plaats${i < 3 ? ` m${i + 1}` : ''}`}>{i + 1}</span>
                    <span className="stnd-top-naam">
                      {p.name}
                      <small>{p.teamName}</small>
                    </span>
                    <span className="stnd-top-ptn">
                      {p.points} ptn
                      <small>
                        {p.goals} {p.goals === 1 ? 'doelpunt' : 'doelpunten'}
                      </small>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  )
}
