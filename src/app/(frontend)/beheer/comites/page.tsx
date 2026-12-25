import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { laadOrganen } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { FederatieAlleen } from '../FederatieAlleen'
import { ComiteBeheer } from './ComiteBeheer'
import '../../hub/hub.css'
import '../../info/info.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Comités — Krachtbal Live' }

export default async function ComitesPage() {
  if (!isFederationLevel(await getAuthUser())) return <FederatieAlleen titel="Comités" />
  const payload = await getPayloadClient()
  const organen = await laadOrganen(payload)
  const ids = [...new Set(organen.flatMap((o) => o.leden.map((l) => l.u)).filter((u): u is number => u != null))]
  const mail = new Map(ids.length ? (await payload.find({ collection: 'users', where: { id: { in: ids } }, select: { email: true }, depth: 0, limit: ids.length, overrideAccess: true })).docs.map((u) => [Number(u.id), String(u.email)]) : [])
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site">
        <h1 className="page-title">Comités</h1>
        <ComiteBeheer comites={organen.map((o) => ({ ...o, leden: o.leden.map((l) => ({ n: l.n, f: l.f, s: l.s ? String(l.s) : '', mail: (l.u != null && mail.get(l.u)) || '' })) }))} />
      </div>
    </>
  )
}
