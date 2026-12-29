import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { seizoenBeeld, seizoenInBeeld } from '@/lib/seizoen-server'
import { FederatieAlleen } from '../FederatieAlleen'
import { SeizoenSlot } from './SeizoenSlot'
import '@/components/vlak.css'
import './seizoen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Seizoen afsluiten — Krachtbal Live' }

/** Kampioenen, stijgers en dalers: eindstand vastleggen en het nieuwe seizoen starten (lib/seizoen-server.ts). */
export default async function SeizoenPage({ searchParams }: { searchParams: Promise<{ seizoen?: string }> }) {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) return <FederatieAlleen titel="Seizoen afsluiten" />
  const payload = await getPayloadClient()
  const gevraagd = (await searchParams).seizoen
  const seizoen = /^\d{4}-\d{4}$/.test(gevraagd ?? '') ? gevraagd! : await seizoenInBeeld(payload)
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <SeizoenSlot begin={await seizoenBeeld(payload, seizoen)} />
      </div>
    </>
  )
}
