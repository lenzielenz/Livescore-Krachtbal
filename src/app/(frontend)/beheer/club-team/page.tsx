import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { hasRole, userClubId } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { heeftPlaats } from '@/lib/berichten'
import { leesRechten, rechtenVan, rechtenVanClub } from '@/lib/club-rechten'
import { getPayloadClient } from '@/lib/payload-client'
import { wachtFuncties } from '@/lib/lid-functies'
import { eigenPloegen } from '@/lib/ploegen-verdelen'
import { ClubTeamManager, type Member, type PlayerOption, type TeamOption } from './ClubTeamManager'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Rechten — Krachtbal Live' }

// De federatie beheert staf/admins; die accounts raakt een club-beheerder hier niet aan.
// Een scheidsrechter mag ook clublid zijn: de club zet dan enkel zijn club-subrol, zijn scheidsrechterrol blijft.
const PROTECTED = ['admin', 'federatie', 'club-beheerder']

const relId = (v: unknown): number | null =>
  v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : typeof v === 'number' ? v : null

// De tweede trap (lib/club-rechten.ts): de clubbeheerder deelt aan leden van de EIGEN club uit wat zijn club van de
// federatie kreeg, en zegt wie coach of trainer is. Wie beheerder is, beslist de federatie (/beheer/rechten).
export default async function ClubTeamPage() {
  const me = await getAuthUser()
  if (!hasRole(me, 'club-beheerder')) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site site-breed">
          <h1 className="page-title">Rechten</h1>
          <p className="empty">
            Enkel voor de clubbeheerder.{' '}
            <Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen</Link>
          </p>
        </div>
      </>
    )
  }
  const myClub = userClubId(me)
  if (myClub == null) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site site-breed">
          <h1 className="page-title">Rechten</h1>
          <p className="empty">
            Je account hoort nog bij geen club. Vraag het aan de federatie.
          </p>
        </div>
      </>
    )
  }

  const payload = await getPayloadClient()
  const meId = Number((me as { id: number }).id)
  const relIds = (v: unknown): number[] => (Array.isArray(v) ? v.map(relId).filter((x): x is number => x != null) : [])
  const functiesVan = (u: unknown): string[] => {
    const f = (u as { clubFuncties?: unknown }).clubFuncties
    return Array.isArray(f) ? f.map(String) : []
  }
  const [usersRes, playersRes, teamsRes] = await Promise.all([
    payload
      .find({ collection: 'users', where: { club: { equals: myClub } }, sort: 'email', depth: 0, limit: 1000 })
      .catch(() => ({ docs: [] as Record<string, unknown>[] })),
    payload
      .find({
        collection: 'players',
        where: { and: [{ 'team.club': { equals: myClub } }, competitionWhere()] },
        sort: 'name',
        depth: 0,
        limit: 2000,
      })
      .catch(() => ({ docs: [] as Record<string, unknown>[] })),
    payload
      .find({ collection: 'teams', where: { and: [{ club: { equals: myClub } }, competitionWhere()] }, sort: 'name', depth: 0, limit: 200 })
      .catch(() => ({ docs: [] as Record<string, unknown>[] })),
  ])
  // Elke ploeg heet zoals de club; pas de reeks zegt welke het is.
  const teams: TeamOption[] = eigenPloegen(teamsRes.docs as { id: unknown }[]).map(({ id, naam, reeks }) => ({ id, naam, reeks }))
  const ikDoc = usersRes.docs.find((u) => Number(u.id) === meId) ?? me

  const metLogin = new Set(usersRes.docs.map((u) => relId((u as { player?: unknown }).player)))
  const players: PlayerOption[] = playersRes.docs.map((p) => ({
    id: p.id as number,
    login: metLogin.has(Number(p.id)),
    name: (p as { name?: string }).name ?? '—',
    shirtNumber: (p as { shirtNumber?: number | null }).shirtNumber || null,
  }))

  // Een functie of recht dat de club bij een lid zonder login zette (/club/leden): gaat in zodra hij een login heeft.
  const wachtend = playersRes.docs
    .map((p) => ({ id: Number(p.id), naam: String((p as { name?: string }).name ?? ''), ...wachtFuncties(p as { wachtFuncties?: string | null; wachtTeams?: string | null }), rechten: leesRechten((p as { wachtRechten?: unknown }).wachtRechten) }))
    .filter((p) => p.rechten.length || p.functies.some((f) => f !== 'speler' && f !== 'lid'))

  const members: Member[] = usersRes.docs
    .map((u) => ({
      id: u.id as number,
      name: (u as { name?: string }).name ?? null,
      email: (u as { email?: string }).email ?? '',
      roles: Array.isArray((u as { roles?: unknown }).roles) ? (u as { roles: string[] }).roles : [],
      rechten: rechtenVan(u),
      bereikbaar: heeftPlaats(u),
      playerId: relId((u as { player?: unknown }).player),
      functies: functiesVan(u),
      functieTeams: relIds((u as { functieTeams?: unknown }).functieTeams),
    }))
    .filter((u) => u.id !== meId && !u.roles.some((r) => PROTECTED.includes(r)))
    .map((u) => ({ id: u.id, name: u.name, email: u.email, rechten: u.rechten, bereikbaar: u.bereikbaar, playerId: u.playerId, functies: u.functies, functieTeams: u.functieTeams }))

  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Rechten</h1>
        <ClubTeamManager
          members={members}
          players={players}
          teams={teams}
          wachtend={wachtend}
          kan={rechtenVanClub(me)}
          ik={{ id: meId, name: String((ikDoc as { name?: unknown }).name ?? ''), email: '', rechten: null, bereikbaar: false, playerId: null, functies: functiesVan(ikDoc), functieTeams: relIds((ikDoc as { functieTeams?: unknown }).functieTeams) }}
        />
      </div>
    </>
  )
}
