import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel, userClubId } from '@/lib/access'
import { magInClub } from '@/lib/club-rechten'
import { getAuthUser } from '@/lib/auth-user'
import { isJuni } from '@/lib/clubwissel'
import { wisselsVan } from '@/lib/clubwissel-server'
import { relId } from '@/lib/meldingen'
import { getPayloadClient } from '@/lib/payload-client'
import { reeksNaam } from '@/lib/reeksen'
import { Wissels } from './Wissels'
import '@/components/vlak.css'
import './wissels.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Clubwissel — krachtbal.live' }

/** Een speler laten overkomen of vrijgeven; een speler of ouder ziet hier zijn eigen wissel (lib/clubwissel-server.ts). */
export default async function WisselsPage() {
  const me = await getAuthUser()
  if (!me) {
    return (
      <>
        <SiteHeader active="clubs" />
        <div className="site">
          <h1 className="page-title">Clubwissel</h1>
          <p className="empty">
            <Link href="/inloggen?next=/club/wissels">Log in</Link>
          </p>
        </div>
      </>
    )
  }
  const payload = await getPayloadClient()
  const fed = isFederationLevel(me)
  const club = magInClub(me, 'leden') && userClubId(me) != null ? Number(userClubId(me)) : null
  const u = me as { player?: unknown; kinderen?: unknown[] }
  const eigen = [relId(u.player), ...(u.kinderen ?? []).map(relId)].filter((x): x is number => x != null)
  const [rijen, teams, leden] = await Promise.all([
    wisselsVan(payload, me as never),
    club != null || fed
      ? payload.find({ collection: 'teams', where: { and: [...(club != null ? [{ club: { equals: club } }] : []), { analyseOnly: { not_equals: true } }] }, sort: 'name', depth: 1, limit: 0, pagination: false, overrideAccess: true })
      : { docs: [] },
    eigen.length ? payload.find({ collection: 'players', where: { id: { in: eigen } }, select: { name: true }, depth: 0, limit: eigen.length, overrideAccess: true }) : { docs: [] },
  ])
  const ploegen = teams.docs.map((t) => ({ id: Number(t.id), naam: club != null && t.reeks && t.reeks !== 'andere' ? reeksNaam(t.reeks) : String(t.name), club: t.club && typeof t.club === 'object' ? String(t.club.name) : '' }))
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <Wissels rijen={rijen} ploegen={ploegen} staf={club != null || fed} fed={fed && club == null} juni={isJuni()} leden={leden.docs.map((p) => ({ id: Number(p.id), naam: String(p.name) }))} />
      </div>
    </>
  )
}
