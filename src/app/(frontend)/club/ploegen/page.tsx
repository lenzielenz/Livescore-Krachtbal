import Link from 'next/link'

import { SiteHeader } from '@/components/SiteHeader'
import { getAuthUser } from '@/lib/auth-user'
import { getPayloadClient } from '@/lib/payload-client'
import { laadVerdeling } from '@/lib/ploegen-verdelen-server'
import { Ploegen } from './Ploegen'
import '../../hub/hub.css'
import '../../info/info.css'
import './ploegen.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Ploegen — Krachtbal Live' }

/** De club verdeelt haar spelers over de ploegen en hun coach; een coach ziet hier zijn eigen ploeg. */
export default async function PloegenPage() {
  const user = await getAuthUser()
  const v = await laadVerdeling(await getPayloadClient(), user)
  return (
    <>
      <SiteHeader active="clubs" />
      <div className="site site-breed">
        {v ? (
          <Ploegen {...v} />
        ) : (
          <>
            <h1 className="page-title">Ploegen</h1>
            <p className="empty">{user ? 'Je leidt nog geen ploeg. Je clubbeheerder kiest de coaches.' : <Link href="/inloggen?next=/club/ploegen">Log in</Link>}</p>
          </>
        )}
      </div>
    </>
  )
}
