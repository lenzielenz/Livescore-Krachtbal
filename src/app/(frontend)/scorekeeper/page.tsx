import Link from 'next/link'

import Ic from '@/components/Ic'
import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { mayScoreMatch, type AuthedUser } from '@/lib/api-auth'
import { getAuthUser } from '@/lib/auth-user'
import { buildMatchState } from '@/lib/match-engine'
import { getMatchReadiness } from '@/lib/matchsheet-data'
import { getPayloadClient } from '@/lib/payload-client'
import { isSupportersMode } from '@/lib/score-mode'
import { testRecht } from '@/lib/testspelers-server'
import { formatDateBE } from '@/lib/datetime'

export const dynamic = 'force-dynamic'

type Row = {
  id: number
  status: string
  date: string
  home: string
  away: string
  score: { home: number; away: number }
  ready: boolean
  // Status van de twee start-voorwaarden, zodat de hub toont wat er nog moet gebeuren.
  opstellingOk: boolean
  refereeOk: boolean
  // Supporters-wedstrijd: vrije livescore, geen scheidsrechter-/aftekenflow.
  supportersMode: boolean
  /** Wie deze lopende wedstrijd al aantekent (een ander), of null: dan geen aanteken-link. */
  andereTafel: string | null
}

export default async function ScorekeeperHub() {
  const payload = await getPayloadClient()
  // Eén knop voor alle wedstrijden: staat het platform in supporters-modus (vrije livescore)?
  const supportersMode = await isSupportersMode(payload)
  const user = (await getAuthUser()) as unknown as AuthedUser | null
  const userId = user ? Number(user.id) : null
  const magTesten = (await testRecht(payload, user)) != null
  const federatie = isFederationLevel(user)
  const matches = await payload.find({
    collection: 'matches',
    where: { status: { in: ['scheduled', 'live'] } },
    sort: 'date',
    depth: 0,
    limit: 100,
  })

  const rows: Row[] = []
  for (const m of matches.docs) {
    // Demo-/oefenwedstrijden horen niet in de gewone lijsten — die start je via /demo.
    // Analyse-only wedstrijden start je via de analysemodule.
    if ((m as { isDemo?: boolean }).isDemo || (m as { analyseOnly?: boolean }).analyseOnly) continue
    try {
      // Federatieflow: enkel de wedstrijden die jij mag aantekenen (zie mayScoreMatch). Anders
      // stond hier elke wedstrijd voor elke bezoeker, met een knop die toch op 403 uitkwam.
      if (!supportersMode && !(await mayScoreMatch(payload, user, m.id))) continue
      const s = await buildMatchState(payload, m.id)
      const isLive = s.match.status === 'live'
      const r = isLive ? null : await getMatchReadiness(payload, m.id)
      rows.push({
        id: m.id,
        status: s.match.status,
        date: m.date,
        home: s.teams.home.name,
        away: s.teams.away.name,
        score: s.score,
        ready: isLive || supportersMode ? true : (r?.ready ?? false),
        opstellingOk: isLive ? true : Boolean(r?.homeOk && r?.awayOk),
        refereeOk: isLive ? true : Boolean(r?.refereeOk),
        supportersMode,
        andereTafel:
          s.trust.claimActive && s.trust.scorerId != null && Number(s.trust.scorerId) !== userId && !federatie
            ? (s.trust.scorerName ?? 'Iemand anders')
            : null,
      })
    } catch {
      // Wedstrijd met ontbrekende ploeg-referentie overslaan.
    }
  }

  const live = rows.filter((r) => r.status === 'live')
  const scheduled = rows.filter((r) => r.status === 'scheduled')

  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site">
      <h1 className="page-title">
        Aantekenen <span className="brand">·</span> Scorekeeper
      </h1>
      <p className="empty">
        {!supportersMode && !user
          ? 'Log in om de wedstrijden te zien die jij mag aantekenen.'
          : 'Kies een wedstrijd om te starten of bij te werken. Open dit scherm op een tablet bij het veld.'}
      </p>

      {/* prefetch uit: elk bezoek aan /demo maakt een verse testwedstrijd. */}
      {magTesten && (
        <Link href="/demo" prefetch={false} className="mh-test">
          <span aria-hidden><Ic>🧪</Ic></span>
          <span>
            <b>Testwedstrijd</b>
            <small>Vijf testspelers per ploeg. Telt nergens mee.</small>
          </span>
          <span aria-hidden><Ic>▶</Ic></span>
        </Link>
      )}

      <Section title="Live — nu aan het aantekenen" rows={live} empty="Geen lopende wedstrijden." />
      {/* In supportersmodus valt er niets klaar te zetten: tik en begin. */}
      <Section
        title={supportersMode ? 'Gepland — tik om te starten' : 'Gepland — eerst klaarzetten, dan starten'}
        rows={scheduled}
        empty="Geen geplande wedstrijden. Maak er een aan via Beheer."
      />
      </div>
    </>
  )
}

function Section({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  return (
    <section>
      <h2 className="section-title">{title}</h2>
      {rows.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <div className="match-list">
          {rows.map((m) => (
            <div key={m.id} className="mh-item">
              <Link href={m.andereTafel ? `/match/${m.id}` : `/scorekeeper/${m.id}`} className="match-card">
                <span className="home">{m.home}</span>
                <span className="mid">
                  {m.status === 'live' ? (
                    <>
                      <div className="mc-score">{m.score.home} – {m.score.away}</div>
                      <span className="badge-live"><Ic>{m.andereTafel ? `🔒 ${m.andereTafel} tekent aan` : 'LIVE · aantekenen'}</Ic></span>
                    </>
                  ) : (
                    <span className="mc-meta">
                      {formatDateBE(new Date(m.date), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      <br />
                      {m.ready ? (
                        <strong className="mc-ready"><Ic>✓</Ic> klaar — tik om te starten <Ic>▶</Ic></strong>
                      ) : (
                        <span className="mc-locked"><Ic>🔒</Ic> nog niet startklaar</span>
                      )}
                    </span>
                  )}
                </span>
                <span className="away">{m.away}</span>
              </Link>
              <MatchSteps m={m} />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// Genummerde, statusbewuste stappenstrook onder elke wedstrijd. Maakt zichtbaar wat er vóór
// de start nog moet gebeuren (opstelling + akkoord scheidsrechter) en welke stap de start
// vrijgeeft, zodat niemand nog hoeft te raden waar hij moet zijn.
function MatchSteps({ m }: { m: Row }) {
  const live = m.status === 'live'
  // Supporters-wedstrijd: vrije livescore. De hele scheidsrechter-/aftekenflow valt weg —
  // enkel de score doorgeven. Toon dus alleen de start-/aantekenknop.
  if (m.supportersMode) {
    return (
      <div className="mh-steps">
        <span className="mh-steps-lead">🎉 Vrije livescore</span>
        <Step
          n={1}
          href={`/scorekeeper/${m.id}`}
          label={live ? 'Aantekenen' : 'Score invullen'}
          state={live ? 'active' : 'ready'}
          isGate
        />
      </div>
    )
  }
  return (
    <div className="mh-steps">
      <span className="mh-steps-lead">{live ? 'Stappen' : 'Vóór de start'}</span>
      <Step n={1} href={`/opstelling/${m.id}`} label="Opstelling" done={m.opstellingOk} />
      <Step n={2} href={`/scheidsrechter/${m.id}`} label="Scheidsrechter" done={m.refereeOk} />
      <Step
        n={3}
        href={`/scorekeeper/${m.id}`}
        label={live ? 'Aantekenen' : 'Starten'}
        state={live ? 'active' : m.ready ? 'ready' : 'locked'}
        isGate
      />
      <Step n={4} href={`/aftekenen/${m.id}`} label="Aftekenen" muted={!live} />
    </div>
  )
}

function Step({
  n,
  href,
  label,
  done,
  state,
  muted,
  isGate,
}: {
  n: number
  href: string
  label: string
  done?: boolean
  state?: 'active' | 'ready' | 'locked'
  muted?: boolean
  isGate?: boolean
}) {
  const cls = [
    'mh-step',
    done ? 'done' : '',
    muted ? 'muted' : '',
    isGate ? 'gate' : '',
    state ? `is-${state}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <Link href={href} className={cls}>
      <span className="mh-step-num"><Ic>{done ? '✓' : isGate ? '▶' : n}</Ic></span>
      <span className="mh-step-label">{label}</span>
    </Link>
  )
}
