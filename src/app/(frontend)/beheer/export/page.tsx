import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { exportTellen } from '@/lib/federatie-export'
import { getPayloadClient } from '@/lib/payload-client'
import { FederatieAlleen } from '../FederatieAlleen'
import { Download } from './Download'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Alles downloaden — Krachtbal Live' }

/** Alles van de federatie in één zip: haar gegevens zijn van haar. */
export default async function ExportPage() {
  if (!isFederationLevel(await getAuthUser())) return <FederatieAlleen titel="Alles downloaden" />
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site">
        <Download wat={await exportTellen(await getPayloadClient())} />
      </div>
    </>
  )
}
