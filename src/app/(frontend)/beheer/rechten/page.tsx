import Link from 'next/link'
import type { ReactNode } from 'react'

import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { clubsMetRechten } from '@/lib/club-rechten-beheer'
import { FUNCTIES } from '@/lib/function-grants'
import { getPayloadClient } from '@/lib/payload-client'
import { ClubRechten } from './ClubRechten'
import { RechtenManager, type Grant } from './RechtenManager'
import '../attesten/attesten.css'
import '../leden/leden.css'
import './rechten.css'

export const dynamic = 'force-dynamic'

const rel = (v: unknown): { id: number | null; label: string } => {
  if (v && typeof v === 'object') {
    const o = v as { id?: number; name?: unknown; email?: unknown }
    return { id: o.id ?? null, label: String(o.name ?? o.email ?? '—') }
  }
  return { id: typeof v === 'number' ? v : null, label: '—' }
}

// Rechten in trappen (lib/club-rechten.ts). Eerst de clubs: wat mag elke club, en wie beheert ze? De clubbeheerder deelt
// dat zelf uit aan zijn leden (/beheer/club-team). Onder "Eén persoon" staan de losse functies van de federatie, zoals
// scheidsrechters verdelen (lib/function-grants.ts).
export default async function RechtenPage({ searchParams }: { searchParams: Promise<{ toon?: string }> }) {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) {
    return (
      <>
        <SiteHeader active="federatie" />
        <div className="site site-breed">
          <h1 className="page-title">Rechten</h1>
          <p className="empty">
            Enkel de federatie.{' '}
            <Link href="/inloggen" style={{ color: 'var(--accent)' }}>Inloggen</Link>
          </p>
        </div>
      </>
    )
  }

  const payload = await getPayloadClient()
  const persoon = (await searchParams).toon === 'persoon'
  const kader = (inhoud: ReactNode) => (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <h1 className="page-title">Rechten</h1>
        <nav className="an-tabs" aria-label="Rechten van">
          <Link href="/beheer/rechten" aria-current={persoon ? undefined : 'page'}>Clubs</Link>
          <Link href="/beheer/rechten?toon=persoon" aria-current={persoon ? 'page' : undefined}>Eén persoon</Link>
        </nav>
        {inhoud}
      </div>
    </>
  )
  if (!persoon) return kader(<ClubRechten clubs={await clubsMetRechten(payload)} />)
  const [usersRes, clubsRes, grantsRes] = await Promise.all([
    payload.find({ collection: 'users', sort: 'email', depth: 0, limit: 2000 }).catch(() => ({ docs: [] as Record<string, unknown>[] })),
    payload.find({ collection: 'clubs', where: competitionWhere(), sort: 'name', depth: 0, limit: 500 }).catch(() => ({ docs: [] as { id: number; name: string }[] })),
    payload.find({ collection: 'function-grants', sort: '-createdAt', depth: 1, limit: 1000 }).catch(() => ({ docs: [] as Record<string, unknown>[] })),
  ])

  const users = usersRes.docs.map((u) => ({ id: u.id as number, label: String((u as { name?: unknown }).name ?? (u as { email?: unknown }).email ?? '—') }))
  const clubs = clubsRes.docs.map((c) => ({ id: c.id as number, name: c.name as string }))

  const grants: Grant[] = grantsRes.docs.map((g) => {
    const u = rel((g as { user?: unknown }).user)
    const c = rel((g as { club?: unknown }).club)
    return { id: (g as { id: number }).id, userId: u.id ?? 0, userLabel: u.label, functie: String((g as { functie?: unknown }).functie ?? ''), clubId: c.id, clubName: c.id ? c.label : null }
  })

  return kader(<RechtenManager grants={grants} users={users} clubs={clubs} functies={FUNCTIES} />)
}
