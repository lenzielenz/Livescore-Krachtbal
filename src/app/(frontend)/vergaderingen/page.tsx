import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { magBeheren } from '@/lib/documenten'
import { kijkerVan, laadOrganen } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { mijnVergaderingen } from '@/lib/vergaderingen-server'
import { Vergaderingen } from './Vergaderingen'
import '../hub/hub.css'
import '../info/info.css'
import '../documenten/documenten.css'
import './vergaderingen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Vergaderingen — Krachtbal Live' }

export default async function VergaderingenPage() {
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/vergaderingen')
  const payload = await getPayloadClient()
  const organen = await laadOrganen(payload)
  const k = await kijkerVan(payload, user, organen)
  const { lijst, taken } = await mijnVergaderingen(payload, user, k)
  const wie: [string, string][] = [
    ...(k.club != null ? [['club', 'Mijn club'] as [string, string]] : []),
    ...organen.filter((o) => magBeheren(k, { club: null, orgaan: o.code })).map((o) => [o.code, o.kort] as [string, string]),
  ]
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Vergaderingen lijst={lijst} taken={taken} wie={wie} nu={new Date().toISOString()} />
      </div>
    </>
  )
}
