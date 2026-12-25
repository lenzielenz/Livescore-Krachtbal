import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, isFederationLevel } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { AnalyseNav } from '../AnalyseNav'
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
import '../analyse.css'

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
        <SiteHeader active="analyse" />
        <div className="site">
          <h1 className="page-title"><span className="brand">Uitslagen importeren</span></h1>
          <p className="empty">Enkel federatie/admin kan uitslagen importeren.{' '}<Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen</Link></p>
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
      <SiteHeader active="analyse" />
      <div className="site">
        <AnalyseNav active="overzicht" />
        <div className="an-head-bar">
          <h1 className="page-title"><span className="brand">Uitslagen importeren</span></h1>
        </div>
        <p className="an-intro">Wedstrijden-export (.xls). Eerst <em>Voorbeeld</em>, dan <em>Importeren</em>.</p>

        <ResultsImport />

        <h2 className="an-sub" id="uitslagen-federatie"><Ic>🔄</Ic> Uitslagen ophalen bij de federatie</h2>
        <p className="an-intro">
          Haalt de kalenderpagina van krachtbal.be op en neemt de eindstanden over. Wedstrijden die
          wij zélf aantekenden (worpen of een ingediend wedstrijdblad) blijven onaangeroerd. Eerst
          <em> Ophalen en tonen</em>, dan <em>Overnemen</em>. Wil je dit automatisch elke speeldag?
          Zet dan een scheduler op <code>/api/cron/uitslagen</code> — zie <code>.env.example</code>.
        </p>
        <UitslagenSync />

        <h2 className="an-sub"><Ic>🏆</Ic> Bekerloting overnemen</h2>
        <p className="an-intro">
          Zet de loting van <code>krachtbal.be/bekercompetitie.php</code> met datum en uur op de kalender. Bekerwedstrijden
          tellen niet mee in de rangschikking en verschijnen met een <Ic>🏆</Ic> op het live-bord. Nieuwe rondes en verplaatsingen
          komen er vanzelf bij met de uitslagen-sync (elk uur in het weekend, <code>/api/cron/beker</code>).
        </p>
        <BekerSync />

        <h2 className="an-sub"><Ic>📋</Ic> Reeksindeling importeren (club + ploeg + reeks + uur)</h2>
        <p className="an-intro">De federatie-reeksindeling-PDF: maakt automatisch de clubs en ploegen aan met hun reeks én zet meteen het thuisuur (dag + uur). Kies het seizoen, eerst <em>Voorbeeld</em>, daarna <em>Importeren</em>. Bestaande clubs/ploegen blijven behouden.</p>
        <ReeksindelingTeamsImport />

        <h2 className="an-sub"><Ic>🕑</Ic> Thuisuren uit de reeksindeling</h2>
        <p className="an-intro">Reeksindeling-PDF. Eerst <em>Voorbeeld</em>, dan <em>Thuisuren instellen</em>.</p>
        <ReeksindelingImport />

        <h2 className="an-sub"><Ic>🧹</Ic> Bulk-opkuis: lege ploegen &amp; clubs</h2>
        <p className="an-intro">Verwijdert in één keer alle lege ploegen (geen spelers én geen wedstrijden) en lege clubs (geen ploegen, geen account). Handig om foutief aangemaakte records op te kuisen. Eerst <em>Voorbeeld</em>.</p>
        <EmptyCleanup />

        <h2 className="an-sub"><Ic>🧹</Ic> Dubbele ploegen opkuisen</h2>
        <p className="an-intro">Voegt ploegen/clubs samen die dezelfde zijn maar net anders geschreven (per reeks). Eerst <em>Voorbeeld</em>.</p>
        <DedupeTool />

        <h2 className="an-sub"><Ic>🏷️</Ic> Ploegen bij hun club</h2>
        <p className="an-intro">Koppelt elke ploeg aan de club waarvan haar naam het ploegkenmerk laat vallen ("KBC St. Michiels A-1" en "… B-2" → "KBC St. Michiels"), zodat al haar ploegen hetzelfde logo en dezelfde kleuren dragen. Leeg geraakte clubs-per-ploeg verdwijnen. Eerst <em>Voorbeeld</em>.</p>
        <ClubKoppelen />

        <h2 className="an-sub"><Ic>🔗</Ic> Clubs samenvoegen</h2>
        <p className="an-intro">Twee clubrecords die dezelfde club zijn (bv. "KBC St. Michiels" en "Sint-Michiels") handmatig samenvoegen. Ploegen, trainingen en accounts verhuizen naar de behouden club.</p>
        <ClubMerge clubs={mergeClubs} />

        <h2 className="an-sub"><Ic>🗑</Ic> Ploeg verwijderen</h2>
        <p className="an-intro">Verwijder een dubbele of test-ploeg samen met haar spelers. Handig wanneer twee ploegen eigenlijk dezelfde zijn (bv. verschillend geschreven) en samenvoegen niet lukt.</p>
        <TeamCleanup teams={cleanupTeams} />
      </div>
    </>
  )
}
