import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { aflopendeMandaten, avLijst } from '@/lib/algemene-vergadering-server'
import { getAuthUser } from '@/lib/auth-user'
import { dateStrBE } from '@/lib/datetime'
import { getPayloadClient } from '@/lib/payload-client'
import { AvLijst } from './AvLijst'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Algemene vergadering — Krachtbal Live' }

/** De algemene vergaderingen: de federatie bereidt ze voor, de werkende leden stemmen er. */
export default async function AlgemeneVergaderingenPage() {
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/algemene-vergadering')
  const payload = await getPayloadClient()
  const d = await avLijst(payload, user)
  return (
    <>
      <SiteHeader active="federatie" />
      <div className="site site-breed">
        <AvLijst {...d} mandaten={d.fed ? await aflopendeMandaten(payload, Number(dateStrBE().slice(0, 4)) + 1) : []} />
      </div>
    </>
  )
}
