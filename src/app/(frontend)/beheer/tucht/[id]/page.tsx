import { notFound, redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { TuchtZaak } from '@/components/TuchtZaak'
import { isFederationLevel } from '@/lib/access'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { zaakBeeld } from '@/lib/tucht-server'
import { FederatieAlleen } from '../../FederatieAlleen'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tuchtzaak — Krachtbal Live' }

export default async function TuchtZaakBeheerPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getAuthUser()
  if (!isFederationLevel(me)) return <FederatieAlleen titel="Tucht" />
  const id = Number((await params).id)
  const z = await zaakBeeld(await getPayloadClient(), me, id)
  if (!z) notFound()
  // Je eigen zaak behandel je niet: dan zie je ze als betrokkene.
  if (z.rol === 'zelf') redirect(`/tucht/${id}`)
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <TuchtZaak begin={z} />
      </div>
    </>
  )
}
