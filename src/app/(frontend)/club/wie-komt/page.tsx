import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { ploegenVan, wieKomt } from '@/lib/wie-komt'
import { WieKomt } from './WieKomt'
import './wie-komt.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Wie komt? — Krachtbal Live' }

// Voor coach, trainer en clubstaf: per komende wedstrijd wie er is. Spelers en ouders antwoorden op /hub.
export default async function WieKomtPage() {
  const user = await getAuthUser()
  const payload = await getPayloadClient()
  const ploegen = user ? await ploegenVan(payload, user) : []
  const lijst = await wieKomt(payload, ploegen)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <h1 className="page-title">Wie komt?</h1>
        {!ploegen.length ? <p className="empty">Je leidt geen ploeg.</p> : !lijst.length ? <p className="empty">Geen wedstrijden de komende 3 weken.</p> : <WieKomt lijst={lijst} />}
      </div>
    </>
  )
}
