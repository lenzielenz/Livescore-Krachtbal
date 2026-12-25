import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { alleBestellingen, laadWinkel } from '@/lib/winkel-server'
import { FederatieAlleen } from '../FederatieAlleen'
import { Bestellingen } from './Bestellingen'
import '../../hub/hub.css'
import '../../info/info.css'
import '../../documenten/documenten.css'
import '../../bestellen/bestellen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Bestellingen — Krachtbal Live' }

export default async function BestellingenPage() {
  if (!isFederationLevel(await getAuthUser())) return <FederatieAlleen titel="Bestellingen" />
  const payload = await getPayloadClient()
  const [lijst, winkel] = await Promise.all([alleBestellingen(payload), laadWinkel(payload)])
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site">
        <Bestellingen lijst={lijst} {...winkel} />
      </div>
    </>
  )
}
