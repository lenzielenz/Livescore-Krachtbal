import Link from 'next/link'

import { FlowNietNodig } from '@/components/FlowNietNodig'
import { MatchDayNav } from '@/components/MatchDayNav'
import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { hasRole, isFederationLevel } from '@/lib/access'
import { type AuthedUser, refereeMayHandleMatch } from '@/lib/api-auth'
import { leidtOpstelling } from '@/lib/club-functies'
import { formatDateBE, formatTimeBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { isSupportersMode } from '@/lib/score-mode'
import { type KantInfo, OpstellingPanes } from './OpstellingPanes'
import '../../hub/hub.css'
import '../../documenten/documenten.css'
import '../../wedstrijdblad.css'
import './opstelling.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Opstelling — Krachtbal Live' }

export default async function OpstellingPage({ params }: { params: Promise<{ matchId: string }> }) {
  const matchId = Number((await params).matchId)
  const payload = await getPayloadClient()
  const match = Number.isFinite(matchId) ? await payload.findByID({ collection: 'matches', id: matchId, depth: 1 }).catch(() => null) : null

  // Analysewedstrijden horen niet in de competitie-wedstrijdbladflow (privé, eigen analyse-database).
  if (!match || match.analyseOnly) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site">
          <p className="empty">Wedstrijd niet gevonden.</p>
          <Link href="/">← Terug</Link>
        </div>
      </>
    )
  }

  const user = (await getAuthUser()) as AuthedUser | null
  const supporters = await isSupportersMode(payload)
  // Elke coach ziet enkel zijn eigen kant; de federatie en de scheidsrechter van deze wedstrijd beide.
  const beide = user != null && (isFederationLevel(user) || (hasRole(user, 'scheidsrechter') && (await refereeMayHandleMatch(payload, user, matchId))))
  const kanten = (['home', 'away'] as const).flatMap((kant): KantInfo[] => {
    const t = kant === 'home' ? match.homeTeam : match.awayTeam
    return t && typeof t === 'object' && (beide || leidtOpstelling(user, { id: t.id, club: t.club, category: t.category })) ? [{ kant, naam: t.name }] : []
  })
  const naam = (t: unknown, anders: string) => (t && typeof t === 'object' ? String((t as { name?: unknown }).name ?? anders) : anders)
  const [thuis, uit] = [naam(match.homeTeam, 'Thuis'), naam(match.awayTeam, 'Uit')]

  // Supportersmodus: een opstelling mag, maar hoeft niet. Wie geen van beide ploegen leidt, gaat meteen naar de score.
  if (supporters && !kanten.length)
    return <FlowNietNodig stap="Opstelling" matchId={String(matchId)} wedstrijd={String(match.title ?? '')} uitleg="Je hoeft geen spelers te kiezen om te kunnen aantekenen." />

  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <header className="op-kop">
          <h1>
            {thuis} <span>–</span> {uit}
          </h1>
          <p>
            {formatDateBE(match.date, { weekday: 'long', day: 'numeric', month: 'long' })} om {formatTimeBE(match.date)}
          </p>
        </header>
        {beide && !supporters && <MatchDayNav matchId={matchId} current="opstelling" />}
        {kanten.length ? (
          <OpstellingPanes matchId={matchId} kanten={kanten} thuis={thuis} uit={uit} />
        ) : (
          <p className="empty">
            {user ? (
              'De coach van de ploeg maakt de opstelling.'
            ) : (
              <Link href={`/inloggen?next=/opstelling/${matchId}`} className="db-knop aan">
                Log in
              </Link>
            )}
          </p>
        )}
      </div>
    </>
  )
}
