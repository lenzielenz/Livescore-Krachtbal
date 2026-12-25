import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { opleidingBeeld } from '@/lib/sr-loopbaan-server'
import { magScheidsrechtersVerdelen } from '@/lib/sr-toegang'
import { FederatieAlleen } from '../FederatieAlleen'
import { Opleiding } from './Opleiding'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Opleiding scheidsrechters — Krachtbal Live' }

export default async function OpleidingPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const me = await getAuthUser()
  const payload = await getPayloadClient()
  if (!(await magScheidsrechtersVerdelen(payload, me))) return <FederatieAlleen titel="Opleiding & brevet" />
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <Opleiding begin={await opleidingBeeld(payload, me)} open={Number((await searchParams).id) || null} />
      </div>
    </>
  )
}
