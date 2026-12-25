import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { kijkerVan } from '@/lib/organen-server'
import { getPayloadClient } from '@/lib/payload-client'
import { laadVergadering } from '@/lib/vergaderingen-server'
import { Vergadering } from './Vergadering'
import '../../hub/hub.css'
import '../../info/info.css'
import '../../documenten/documenten.css'
import '../vergaderingen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Vergadering — Krachtbal Live' }

export default async function VergaderingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getAuthUser()
  if (!user) redirect(`/inloggen?next=/vergaderingen/${encodeURIComponent(id)}`)
  const payload = await getPayloadClient()
  const v = /^\d{1,9}$/.test(id) ? await laadVergadering(payload, await kijkerVan(payload, user), Number(id)) : null
  if (!v) notFound()
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Link href="/vergaderingen" className="inf-terug">
          <ChevronLeft size={18} aria-hidden />
          Vergaderingen
        </Link>
        <Vergadering begin={v} nu={new Date().toISOString()} />
      </div>
    </>
  )
}
