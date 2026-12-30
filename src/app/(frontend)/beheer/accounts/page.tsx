import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { hasRole } from '@/lib/access'
import { competitionWhere } from '@/lib/analyse-access'
import { getAuthUser } from '@/lib/auth-user'
import { clubFunctiesVan } from '@/lib/club-functies'
import { functieZin } from '@/lib/functie-zin'
import { getPayloadClient } from '@/lib/payload-client'
import { type Account, AccountsManager } from './AccountsManager'
import '@/components/namenlijst.css'

export const dynamic = 'force-dynamic'

const rel = (v: unknown): number | null => {
  const id = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  return id == null || !Number.isFinite(Number(id)) ? null : Number(id)
}

// Alle accounts met hun rol. Enkel voor een admin.
export default async function AccountsPage() {
  const me = await getAuthUser()
  if (!hasRole(me, 'admin')) {
    return (
      <>
        <SiteHeader active="federatie" />
        <div className="site site-breed">
          <h1 className="page-title">Accounts</h1>
          <p className="empty">
            Enkel voor een admin. <Link href="/inloggen">Inloggen</Link>
          </p>
        </div>
      </>
    )
  }

  const payload = await getPayloadClient()
  const [users, clubs, officials] = await Promise.all([
    payload.find({ collection: 'users', sort: 'email', depth: 0, limit: 5000, pagination: false, select: { name: true, email: true, roles: true, club: true, official: true, aantekenRechten: true, clubFuncties: true }, overrideAccess: true }),
    payload.find({ collection: 'clubs', where: competitionWhere(), sort: 'name', depth: 0, limit: 500, pagination: false, select: { name: true } }),
    payload.find({ collection: 'officials', where: { type: { equals: 'scheidsrechter' } }, sort: 'name', depth: 0, limit: 1000, pagination: false, select: { name: true }, overrideAccess: true }),
  ])
  const accounts: Account[] = users.docs.map((u) => ({
    id: Number(u.id),
    naam: String(u.name ?? '').trim() || String(u.email ?? '').split('@')[0]!,
    email: String(u.email ?? ''),
    rollen: (u.roles ?? []) as string[],
    club: rel(u.club),
    tornooi: Boolean(u.aantekenRechten),
    dossier: rel(u.official),
    doet: functieZin(clubFunctiesVan(u).filter((f) => f !== 'speler' && f !== 'lid'), [], []).tekst,
  }))
  const keuze = (l: { id: number; name?: string | null }[]) => l.map((x) => ({ id: Number(x.id), naam: String(x.name ?? '') }))

  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site">
        <h1 className="page-title">Accounts</h1>
        <AccountsManager accounts={accounts} clubs={keuze(clubs.docs)} dossiers={keuze(officials.docs)} ik={Number((me as { id: number | string }).id)} />
      </div>
    </>
  )
}
