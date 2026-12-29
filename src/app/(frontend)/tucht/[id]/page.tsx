import { notFound, redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { TuchtZaak } from '@/components/TuchtZaak'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { zaakBeeld } from '@/lib/tucht-server'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Tuchtzaak — Krachtbal Live' }

export default async function TuchtZaakPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getAuthUser()
  const id = Number((await params).id)
  if (!me) redirect(`/inloggen?next=/tucht/${id || ''}`)
  const z = await zaakBeeld(await getPayloadClient(), me, id)
  if (!z) notFound()
  if (z.rol === 'fed') redirect(`/beheer/tucht/${id}`)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        <TuchtZaak begin={z} />
      </div>
    </>
  )
}
