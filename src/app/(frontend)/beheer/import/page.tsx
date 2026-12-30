import { ChevronDown } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { ClubKoppelen } from './ClubKoppelen'
import { ClubMerge, type MergeClub } from './ClubMerge'
import { DedupeTool } from './DedupeTool'
import { EmptyCleanup } from './EmptyCleanup'
import { ReeksindelingImport } from './ReeksindelingImport'
import { ReeksindelingTeamsImport } from './ReeksindelingTeamsImport'
import { ResultsImport } from './ResultsImport'
import { UitslagenSync } from './UitslagenSync'
import { BekerSync } from './BekerSync'
import { TeamCleanup, type CleanupTeam } from './TeamCleanup'
import '../../analyse/analyse.css'
import './import.css'

const relId = (v: unknown): number | null =>
  v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null

export const dynamic = 'force-dynamic'

// Uitslagen importeren (federatie/admin): officiële export → afgewerkte wedstrijden met eindstand.
export default async function ResultsImportPage() {
  const me = await getAuthUser()
  const allowed = isFederationLevel(me) || hasRole(me, 'federatie')
  if (!allowed) {
    return (
      <>
        <SiteHeader active="federatie" />
        <div className="site">
          <h1 className="page-title">Uitslagen &amp; opkuis</h1>
          <p className="empty">Enkel voor de federatie. <Link href="/inloggen">Inloggen</Link></p>
        </div>
      </>
    )
  }

  // Ploegen met hun speler-/wedstrijdaantallen, voor de opkuis-tool.
  const payload = await getPayloadClient()
  const [teamsRes, playersRes, matchesRes, clubsRes] = await Promise.all([
    payload.find({ collection: 'teams', where: competitionWhere(), depth: 1, limit: 8000, sort: 'name' }).catch(() => ({ docs: [] as Record<string, unknown>[] })),
    payload.find({ collection: 'players', where: competitionWhere(), depth: 0, limit: 15000 }).catch(() => ({ docs: [] as Record<string, unknown>[] })),
    payload.find({ collection: 'matches', where: competitionWhere(), depth: 0, limit: 15000 }).catch(() => ({ docs: [] as Record<string, unknown>[] })),
    payload.find({ collection: 'clubs', where: competitionWhere(), depth: 0, limit: 8000, sort: 'name' }).catch(() => ({ docs: [] as Record<string, unknown>[] })),
  ])
  const playerCount = new Map<number, number>()
  for (const p of playersRes.docs) {
    const tid = relId((p as { team?: unknown }).team)
    if (tid != null) playerCount.set(tid, (playerCount.get(tid) ?? 0) + 1)
  }
  const matchCount = new Map<number, number>()
  for (const m of matchesRes.docs) {
    for (const tid of [relId((m as { homeTeam?: unknown }).homeTeam), relId((m as { awayTeam?: unknown }).awayTeam)]) {
      if (tid != null) matchCount.set(tid, (matchCount.get(tid) ?? 0) + 1)
    }
  }
  const cleanupTeams: CleanupTeam[] = teamsRes.docs.map((t) => {
    const id = (t as { id: number }).id
    const club = (t as { club?: unknown }).club
    return {
      id,
      name: String((t as { name?: unknown }).name ?? '—'),
      reeks: reeksNaam((t as { reeks?: unknown }).reeks),
      club: club && typeof club === 'object' ? String((club as { name?: unknown }).name ?? '') : '',
      players: playerCount.get(id) ?? 0,
      matches: matchCount.get(id) ?? 0,
    }
  })

  const mergeClubs: MergeClub[] = clubsRes.docs.map((c) => ({ id: (c as { id: number }).id, name: String((c as { name?: unknown }).name ?? '—') }))

  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site imp">
        <h1 className="page-title">Uitslagen &amp; opkuis</h1>
        <Deel titel="Uitslagen ophalen bij krachtbal.be" zin="Wat wij zelf aantekenden, blijft staan." id="uitslagen-federatie">
          <UitslagenSync />
        </Deel>
        <Deel titel="Bekerloting overnemen" zin="Zet de loting van krachtbal.be op de kalender.">
          <BekerSync />
        </Deel>
        <Deel titel="Uitslagen uit een bestand" zin="De wedstrijden-export (.xls) van de federatie.">
          <ResultsImport />
        </Deel>
        <Deel titel="Clubs en ploegen uit de reeksindeling" zin="Uit de PDF van de federatie. Wat er al is, blijft.">
          <ReeksindelingTeamsImport />
        </Deel>
        <Deel titel="Thuisuren uit de reeksindeling" zin="Uit dezelfde PDF.">
          <ReeksindelingImport />
        </Deel>
        <Deel titel="Dubbele ploegen samenvoegen" zin="Dezelfde ploeg, net anders geschreven.">
          <DedupeTool />
        </Deel>
        <Deel titel="Ploegen bij hun club zetten" zin="Voor het juiste logo en de juiste kleuren.">
          <ClubKoppelen />
        </Deel>
        <Deel titel="Clubs samenvoegen" zin="Alles verhuist naar de club die blijft.">
          <ClubMerge clubs={mergeClubs} />
        </Deel>
        <Deel titel="Lege ploegen en clubs verwijderen" zin="Zonder spelers en zonder wedstrijden.">
          <EmptyCleanup />
        </Deel>
        <Deel titel="Ploeg verwijderen" zin="Samen met haar spelers.">
          <TeamCleanup teams={cleanupTeams} />
        </Deel>
      </div>
    </>
  )
}

/** Eén gereedschap: dicht tot je het nodig hebt. */
function Deel({ titel, zin, id, children }: { titel: string; zin: string; id?: string; children: ReactNode }) {
  return (
    <details className="imp-deel" id={id}>
      <summary>
        <span>
          <b>{titel}</b>
          <small>{zin}</small>
        </span>
        <ChevronDown size={20} aria-hidden />
      </summary>
      <div>{children}</div>
    </details>
  )
}
