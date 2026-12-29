import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { zakenLijst } from '@/lib/tucht-server'
import { FederatieAlleen } from '../FederatieAlleen'
import { Zaken } from './Zaken'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tucht — Krachtbal Live' }

export default async function TuchtBeheerPage() {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) return <FederatieAlleen titel="Tucht" />
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <Zaken rijen={await zakenLijst(await getPayloadClient(), me as never, true)} fed />
      </div>
    </>
  )
}
