import type { Metadata } from 'next'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { redactieVan } from '@/lib/redactie'
import { laadWinkel, mijnBestellingen } from '@/lib/winkel-server'
import { Bestellen } from './Bestellen'
import '../hub/hub.css'
import '../info/info.css'
import '../documenten/documenten.css'
import '../agenda/agenda.css'
import './bestellen.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Krachtballen bestellen — Krachtbal Live',
  description: 'Officiële krachtballen van 800 gram tot 4 kilo, rechtstreeks bij de federatie. Afhalen of verzenden.',
  alternates: { canonical: '/bestellen' },
}

export default async function BestellenPage() {
  const payload = await getPayloadClient()
  const user = (await getAuthUser()) as { id?: unknown; name?: unknown; email?: unknown } | null
  const club = user ? (redactieVan(user, 'geld')?.club ?? null) : null
  const [winkel, mijn, clubDoc, s] = await Promise.all([
    laadWinkel(payload),
    mijnBestellingen(payload, user),
    club != null ? payload.findByID({ collection: 'clubs', id: club, depth: 0, overrideAccess: true }) : null,
    payload.findGlobal({ slug: 'secretariaat', depth: 0 }),
  ])
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Bestellen {...winkel} mijn={mijn} ik={{ naam: String(user?.name ?? ''), email: String(user?.email ?? ''), club: clubDoc?.name ?? null }} afhalen={(s.adres?.trim() || 'Oude Burg 23, 8000 Brugge').split(/\s+-\s+|\n/)[0]!} />
      </div>
    </>
  )
}
