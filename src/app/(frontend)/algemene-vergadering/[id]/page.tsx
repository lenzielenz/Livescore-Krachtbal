import { notFound, redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { isFederationLevel } from '@/lib/access'
import { aflopendeMandaten, laadAv } from '@/lib/algemene-vergadering-server'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE } from '@/lib/datetime'
import { laadOrganen } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { AvZaal } from './AvZaal'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Algemene vergadering — Krachtbal Live' }

export default async function AlgemeneVergaderingPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id) || 0
  const user = await getAuthUser()
  if (!user) redirect(`/inloggen?next=/algemene-vergadering/${id}`)
  const payload = await getPayloadClient()
  const av = await laadAv(payload, user, id)
  if (!av) notFound()
  const fed = isFederationLevel(user)
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <AvZaal begin={av} organen={fed ? (await laadOrganen(payload)).map((o) => ({ code: o.code, kort: o.kort })) : []} mandaten={fed ? await aflopendeMandaten(payload, Number(dateStrBE(new Date(av.datum)).slice(0, 4))) : []} />
      </div>
    </>
  )
}
