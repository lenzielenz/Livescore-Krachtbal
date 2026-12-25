import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { FederatieAlleen } from '../FederatieAlleen'
import { Ledenbestand } from './Ledenbestand'
import '@/components/vlak.css'
import './ledenbestand.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ledenbestand inlezen — Krachtbal Live' }

/** Alle leden van de federatie in één keer uit een Excel- of csv-bestand (lib/ledenbestand-server.ts). */
export default async function LedenbestandPage() {
  if (!isFederationLevel(await getAuthUser())) return <FederatieAlleen titel="Ledenbestand" />
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <Ledenbestand />
      </div>
    </>
  )
}
