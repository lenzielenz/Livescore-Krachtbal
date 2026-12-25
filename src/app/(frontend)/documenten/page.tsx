import type { Metadata } from 'next'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { importDelen, laadDocumenten } from '@/lib/documenten-server'
import { kijkerVan, laadOrganen } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { Documenten } from './Documenten'
import '../hub/hub.css'
import '../info/info.css'
import './documenten.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Documenten — Krachtbal Live',
  description: 'Verslagen, formulieren, reglementen en folders van de krachtbalfederatie.',
  alternates: { canonical: '/documenten' },
}

// Iedereen ziet hier wat publiek is; wie inlogt ook wat voor zijn club of comité bestemd is.
export default async function DocumentenPage({ searchParams }: { searchParams: Promise<{ soort?: string }> }) {
  const payload = await getPayloadClient()
  const organen = await laadOrganen(payload)
  const k = await kijkerVan(payload, await getAuthUser(), organen)
  const docs = await laadDocumenten(payload, k)
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Documenten
          docs={docs}
          organen={organen.map(({ code, kort, naam }) => ({ code, kort, naam }))}
          beheer={{ club: k.club, fed: k.fed, organen: k.organen }}
          delen={k.fed ? importDelen() : []}
          begin={(await searchParams).soort ?? ''}
        />
      </div>
    </>
  )
}
