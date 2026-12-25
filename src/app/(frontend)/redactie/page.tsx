import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { mijnNieuws, redactieVan } from '@/lib/redactie'
import { NieuwsRedactie } from './NieuwsRedactie'
import '../hub/hub.css'
import '../info/info.css'
import '../documenten/documenten.css'
import './redactie.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nieuws schrijven — Krachtbal Live' }

export default async function RedactiePage() {
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/redactie')
  const r = redactieVan(user)
  if (!r) redirect('/nieuws')
  const nieuws = await mijnNieuws(await getPayloadClient(), r)
  return (
    <>
      <SiteHeader />
      <div className="site">
        <NieuwsRedactie nieuws={nieuws} keuze={r.fed && r.club != null} />
      </div>
    </>
  )
}
