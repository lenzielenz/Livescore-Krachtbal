import { ChevronLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { BriefKader } from '@/components/BriefKader'
import { SiteHeader } from '@/components/SiteHeader'
import { relId } from '@/lib/federatie-api'
import { briefOnline } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'
import '../../info/info.css'
import '../../redactie/redactie.css'

export const dynamic = 'force-dynamic'

type Args = { params: Promise<{ id: string }> }
// Zonder redactie: enkel wat verstuurd of online gezet is.
const laad = async (params: Args['params']) => {
  const id = relId((await params).id)
  const b = id == null ? null : await briefOnline(await getPayloadClient(), null, id, '')
  return b && { ...b, id: id! }
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const b = await laad(params)
  return b ? { title: `${b.onderwerp} — Krachtbal Live`, description: `Nieuwsbrief van ${b.van}` } : {}
}

export default async function BriefLezen({ params }: Args) {
  const b = await laad(params)
  if (!b) notFound()
  return (
    <>
      <SiteHeader />
      <div className="site">
        <Link href="/nieuwsbrief" className="inf-terug">
          <ChevronLeft size={18} aria-hidden />
          Nieuwsbrief
        </Link>
        <div className="nb-een">
          <BriefKader src={`/api/redactie/nieuwsbrief/voorbeeld?id=${b.id}`} titel={b.onderwerp} />
        </div>
      </div>
    </>
  )
}
