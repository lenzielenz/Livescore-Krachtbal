import { redirect } from 'next/navigation'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { clubMet } from '@/lib/club-rechten'
import { getPayloadClient } from '@/lib/payload-client'
import { lopendeRonde } from '@/lib/referendum-server'
import { Stemmen } from './Stemmen'
import './referendum.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Speler van het jaar — krachtbal.live' }

// Stemmen voor speler/speelster van het jaar (lib/referendum.ts). Vraagt de federatie op dit moment namen, dan hoort wie
// de leden van zijn club beheert bij het scherm om ze door te geven.
export default async function ReferendumPage() {
  const [user, ronde] = await Promise.all([getAuthUser(), lopendeRonde(await getPayloadClient())])
  if (ronde?.status === 'doorgeven' && clubMet(user, 'leden') != null) redirect('/club/referendum')
  return (
    <>
      <SiteHeader />
      <div className="site">
        <h1 className="page-title">Speler van het jaar {ronde && <span className="brand">{ronde.seizoen}</span>}</h1>
        <Stemmen />
      </div>
    </>
  )
}
