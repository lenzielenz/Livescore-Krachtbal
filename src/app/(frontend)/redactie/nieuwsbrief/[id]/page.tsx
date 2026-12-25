import { ChevronLeft } from 'lucide-react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { mailKlaar } from '@/lib/mail'
import { laadBrief } from '@/lib/nieuwsbrief-server'
import { getPayloadClient } from '@/lib/payload-client'
import { mijnNieuws, redactieVan } from '@/lib/redactie'
import { BriefMaken } from './BriefMaken'
import '../../../hub/hub.css'
import '../../../info/info.css'
import '../../../documenten/documenten.css'
import '../../redactie.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Nieuwsbrief maken — Krachtbal Live' }

export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getAuthUser()
  if (!user) redirect('/inloggen?next=/redactie/nieuwsbrief')
  const r = redactieVan(user)
  const payload = await getPayloadClient()
  const brief = r && /^\d{1,9}$/.test(id) ? await laadBrief(payload, r, Number(id)) : null
  if (!r || !brief) notFound()
  if (brief.status === 'klaar') redirect(`/nieuwsbrief/${brief.id}`)
  const nieuws = (await mijnNieuws(payload, r)).filter((n) => n.publiek && (r.fed || n.vanClub)).slice(0, 40)
  return (
    <>
      <SiteHeader />
      <div className="site site-breed">
        <Link href="/redactie/nieuwsbrief" className="inf-terug">
          <ChevronLeft size={18} aria-hidden />
          Nieuwsbrief
        </Link>
        <BriefMaken begin={brief} nieuws={nieuws.map(({ id: nid, titel }) => ({ id: nid, titel }))} mail={mailKlaar()} />
      </div>
    </>
  )
}
